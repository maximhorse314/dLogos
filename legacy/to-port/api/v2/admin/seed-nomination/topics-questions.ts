// pages/api/v2/admin/seed-nomination/topics-questions.ts
//
// Three modes:
//   legacy   — generate AND save in one call (current behavior; per-section dialogs use this)
//   generate — generate rows only; return them for review/edit
//   apply    — take edited rows from body and insert with seeder profile + source='ai'

import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { isDLogosEmail } from "@/utils/utils";
import { resolveNomineeIdentifier } from "@/admin-legacy/services/nomineeProfileService";
import { ApiResponse } from "@/types/api";
import { createClaudeCompletion } from "@/utils/claudeClient";
import { buildNominationContext } from "@/admin-legacy/utils/seedNomination/context";
import { countAiSeededRows, purgeAiSeededRows } from "@/admin-legacy/utils/seedNomination/idempotency";
import { resolveAuthorId } from "@/admin-legacy/utils/admin/resolveAuthorId";
import { SYSTEM, buildUser } from "@/admin-legacy/utils/seedNomination/prompts/topicsQuestions";
import {
  parseTopicsQuestions,
  extractRefusalReason,
  ApplyTopicsQuestionsSchema,
} from "@/admin-legacy/utils/seedNomination/parsers";

export const config = { maxDuration: 240 };

const BodySchema = z.object({
  podcast_id: z.string().uuid(),
  x_handle: z.string().min(1),
  mode: z.enum(["legacy", "generate", "apply"]).optional().default("legacy"),
  force_regenerate: z.boolean().optional().default(false),
  prompt_override: z.string().optional(),
  rows: ApplyTopicsQuestionsSchema.optional(),
  post_as_dlogos: z.boolean().optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  if (req.method !== "POST") return res.status(405).json(errorResponse("Method not allowed"));

  const sec = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 20, windowMs: 60_000 },
  });
  if (!sec || !("success" in sec) || !sec.success) return;

  const supabase = createBackendSupabaseClient(req);

  // Admin check
  let adminEmail: string | undefined;
  let supabaseUserId: string | undefined;
  try {
    const ids = await getDeepAuthUserIds(req);
    adminEmail = ids.email;
    supabaseUserId = ids.supabaseUserId;
    if (!adminEmail && supabaseUserId) {
      const { data: profile } = await supabase
        .from("profiles").select("email").eq("supabase_user_id", supabaseUserId).single();
      adminEmail = profile?.email;
    }
  } catch {
    return res.status(401).json(errorResponse("Authentication required"));
  }
  if (!adminEmail || !isDLogosEmail(adminEmail)) return res.status(403).json(errorResponse("Admin access required"));
  if (!supabaseUserId) return res.status(401).json(errorResponse("Authentication required"));

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(errorResponse(`Invalid parameters: ${parsed.error.message}`));
  }
  const { podcast_id, x_handle, mode, force_regenerate, rows, post_as_dlogos } = parsed.data;
  // Resolve the identifier (profile slug or x_handle) to an EXISTING profile and
  // use its canonical handle. Never fabricate a handle from raw input — unknown
  // handles auto-create bogus reserved profiles via the sync triggers.
  const nomineeProfile = await resolveNomineeIdentifier(x_handle);
  if (!nomineeProfile) return res.status(404).json(errorResponse(`No speaker profile found for "${x_handle}"`));
  const normalizedHandle = nomineeProfile.x_handle;
  if (!normalizedHandle) return res.status(400).json(errorResponse("This speaker has no X handle; handle-keyed seeding is not supported for X-less profiles"));

  try {
    const authorId = await resolveAuthorId(supabase, post_as_dlogos, supabaseUserId);
    // Idempotency for this endpoint keys on source='ai' (not on the author column),
    // so toggle-OFF rows still count as AI-seeded shape and remain subject to
    // re-run purges. The toggle only changes the row's `creator_id`.
    const idempotencyMatch = { podcast_id, speaker_x_handle: normalizedHandle, source: "ai" };

    // ---- mode=apply -------------------------------------------------------
    if (mode === "apply") {
      if (!rows || rows.length === 0) {
        return res.status(400).json(errorResponse("apply mode requires non-empty rows"));
      }
      // Apply IS replace: purge prior AI-seeded rows so re-seeding doesn't
      // accumulate duplicates. Real human topics are untouched (different source).
      await purgeAiSeededRows({ supabase, table: "topics", match: idempotencyMatch });

      const insertRows = rows.map((it) => ({
        type: it.type,
        title: it.title,
        description: it.description,
        nomination_id: null,
        podcast_id,
        speaker_x_handle: normalizedHandle,
        creator_id: authorId,
        source: "ai",
      }));

      const serviceClient = createBackendServiceRoleClient();
      const { data: inserted, error: insertErr } = await serviceClient
        .from("topics").insert(insertRows).select("id");
      if (insertErr) {
        console.error("[admin/seed-nomination/topics-questions] topics insert failed", insertErr);
        return res.status(500).json(errorResponse("topics_insert_failed", "Couldn't save the topics. Please try again."));
      }
      return res.status(200).json(
        successResponse({
          section: "topics_questions",
          items_created: inserted?.length ?? 0,
          items_skipped: 0,
        })
      );
    }

    // ---- mode=legacy or mode=generate ------------------------------------
    const existingCount = await countAiSeededRows({ supabase, table: "topics", match: idempotencyMatch });
    if (existingCount > 0 && !force_regenerate) {
      return res.status(200).json(
        successResponse({
          section: "topics_questions",
          items_created: 0,
          items_skipped: existingCount,
          skipped: true,
        })
      );
    }
    if (force_regenerate && existingCount > 0 && mode === "legacy") {
      // Legacy callers (per-section dialogs) purge upfront. Generate-only
      // doesn't purge — apply does that when the admin commits.
      await purgeAiSeededRows({ supabase, table: "topics", match: idempotencyMatch });
    }

    const ctx = await buildNominationContext({ supabase, podcastId: podcast_id, normalizedXHandle: normalizedHandle });

    console.log(`[seed-nomination/topics-questions] Generating (${mode}) for ${normalizedHandle} on ${ctx.podcast.name}`);

    const { text, tokenUsage } = await createClaudeCompletion({
      system: SYSTEM,
      user: parsed.data.prompt_override || buildUser(ctx),
      webSearch: true,
    });

    const { items, warnings } = parseTopicsQuestions(text);
    if (items.length === 0) {
      console.error("[seed-nomination/topics-questions] Empty parse — raw Claude output:", {
        textLength: text.length,
        tokenUsage,
        warnings,
        rawText: text,
      });
      const refusal = extractRefusalReason(text);
      const msg = refusal
        ? `Model declined to generate topics & questions: ${refusal}`
        : `Claude returned no usable items. ${warnings.join("; ")}`;
      return res.status(502).json(errorResponse("topics_generation_empty", msg));
    }

    if (mode === "generate") {
      // Return rows for review; no DB write.
      return res.status(200).json(
        successResponse({
          section: "topics_questions",
          rows: items,
          warnings,
          token_usage: tokenUsage,
        })
      );
    }

    // legacy: insert and return counts
    const insertRows = items.map((it) => ({
      type: it.type,
      title: it.title,
      description: it.description,
      nomination_id: null,
      podcast_id,
      speaker_x_handle: normalizedHandle,
      creator_id: authorId,
      source: "ai",
    }));

    const serviceClient = createBackendServiceRoleClient();
    const { data: inserted, error: insertErr } = await serviceClient
      .from("topics").insert(insertRows).select("id");
    if (insertErr) {
      console.error("[admin/seed-nomination/topics-questions] topics insert failed", insertErr);
      return res.status(500).json(errorResponse("topics_insert_failed", "Couldn't save the topics. Please try again."));
    }

    return res.status(200).json(
      successResponse({
        section: "topics_questions",
        items_created: inserted?.length ?? 0,
        items_skipped: 0,
        warnings,
        token_usage: tokenUsage,
      })
    );
  } catch (error) {
    console.error("[seed-nomination/topics-questions] Error:", error);
    return res.status(500).json(
      errorResponse("topics_generate_failed", "Couldn't generate topics. Please try again.")
    );
  }
}
