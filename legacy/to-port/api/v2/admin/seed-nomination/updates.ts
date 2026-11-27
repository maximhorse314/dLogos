// pages/api/v2/admin/seed-nomination/updates.ts
//
// Three modes (see topics-questions.ts):
//   legacy / generate / apply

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
import { getSeederProfileId } from "@/admin-legacy/utils/seedNomination/seeder";
import { countAiSeededRows, purgeAiSeededRows } from "@/admin-legacy/utils/seedNomination/idempotency";
import { SYSTEM, buildUser } from "@/admin-legacy/utils/seedNomination/prompts/updates";
import {
  parseUpdates,
  extractRefusalReason,
  ApplyUpdatesSchema,
} from "@/admin-legacy/utils/seedNomination/parsers";
import { resolveAuthorId } from "@/admin-legacy/utils/admin/resolveAuthorId";

export const config = { maxDuration: 240 };

const BodySchema = z.object({
  podcast_id: z.string().uuid(),
  x_handle: z.string().min(1),
  mode: z.enum(["legacy", "generate", "apply"]).optional().default("legacy"),
  force_regenerate: z.boolean().optional().default(false),
  prompt_override: z.string().optional(),
  rows: ApplyUpdatesSchema.optional(),
  post_as_dlogos: z.boolean().optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  if (req.method !== "POST") return res.status(405).json(errorResponse("Method not allowed"));
  const sec = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"], requireAuth: true,
    rateLimit: { maxRequests: 20, windowMs: 60_000 },
  });
  if (!sec || !("success" in sec) || !sec.success) return;

  const supabase = createBackendSupabaseClient(req);

  let adminEmail: string | undefined;
  let adminAuthUid: string | undefined;
  try {
    const { supabaseUserId, email } = await getDeepAuthUserIds(req);
    adminAuthUid = supabaseUserId;
    adminEmail = email;
    if (!adminEmail && supabaseUserId) {
      const { data: profile } = await supabase
        .from("profiles").select("email").eq("supabase_user_id", supabaseUserId).single();
      adminEmail = profile?.email;
    }
  } catch {
    return res.status(401).json(errorResponse("Authentication required"));
  }
  if (!adminEmail || !isDLogosEmail(adminEmail)) return res.status(403).json(errorResponse("Admin access required"));
  if (!adminAuthUid) return res.status(401).json(errorResponse("Authentication required"));

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(errorResponse(`Invalid parameters: ${parsed.error.message}`));
  const { podcast_id, x_handle, mode, force_regenerate, rows, post_as_dlogos } = parsed.data;
  // Resolve the identifier (profile slug or x_handle) to an EXISTING profile and
  // use its canonical handle. Never fabricate a handle from raw input — unknown
  // handles auto-create bogus reserved profiles via the sync triggers.
  const nomineeProfile = await resolveNomineeIdentifier(x_handle);
  if (!nomineeProfile) return res.status(404).json(errorResponse(`No speaker profile found for "${x_handle}"`));
  const normalizedHandle = nomineeProfile.x_handle;
  if (!normalizedHandle) return res.status(400).json(errorResponse("This speaker has no X handle; handle-keyed seeding is not supported for X-less profiles"));

  try {
    // seederId is needed for idempotencyMatch (keyed on author_id: seederId).
    // authorId is the identity written onto inserted rows — seeder when
    // post_as_dlogos is true/omitted, calling admin's own profile when false.
    const seederId = await getSeederProfileId(supabase);
    const authorId = await resolveAuthorId(supabase, post_as_dlogos, adminAuthUid);
    const idempotencyMatch = { podcast_id, x_handle: normalizedHandle, author_id: seederId };

    // ---- mode=apply -------------------------------------------------------
    if (mode === "apply") {
      if (!rows || rows.length === 0) {
        return res.status(400).json(errorResponse("apply mode requires non-empty rows"));
      }
      await purgeAiSeededRows({ supabase, table: "nomination_updates", match: idempotencyMatch });

      const insertRows = rows.map((u) => ({
        podcast_id,
        x_handle: normalizedHandle,
        title: u.title || null,
        content: u.content,
        author_id: authorId,
      }));

      const serviceClient = createBackendServiceRoleClient();
      const { data: inserted, error: insertErr } = await serviceClient
        .from("nomination_updates").insert(insertRows).select("id");
      if (insertErr) {
        console.error("[admin/seed-nomination/updates] updates insert failed", insertErr);
        return res.status(500).json(errorResponse("updates_insert_failed", "Couldn't save the updates. Please try again."));
      }
      return res.status(200).json(
        successResponse({
          section: "updates",
          items_created: inserted?.length ?? 0,
          items_skipped: 0,
        })
      );
    }

    // ---- mode=legacy or mode=generate ------------------------------------
    const existingCount = await countAiSeededRows({ supabase, table: "nomination_updates", match: idempotencyMatch });
    if (existingCount > 0 && !force_regenerate) {
      return res.status(200).json(
        successResponse({
          section: "updates",
          items_created: 0,
          items_skipped: existingCount,
          skipped: true,
        })
      );
    }
    if (force_regenerate && existingCount > 0 && mode === "legacy") {
      await purgeAiSeededRows({ supabase, table: "nomination_updates", match: idempotencyMatch });
    }

    const ctx = await buildNominationContext({ supabase, podcastId: podcast_id, normalizedXHandle: normalizedHandle });

    console.log(`[seed-nomination/updates] Generating (${mode}) for ${normalizedHandle} on ${ctx.podcast.name}`);

    const { text, tokenUsage } = await createClaudeCompletion({
      system: SYSTEM,
      user: parsed.data.prompt_override || buildUser(ctx),
      webSearch: true,
    });

    const { items, warnings } = parseUpdates(text);
    if (items.length === 0) {
      console.error("[seed-nomination/updates] Empty parse — raw Claude output:", {
        textLength: text.length,
        tokenUsage,
        warnings,
        rawText: text,
      });
      const refusal = extractRefusalReason(text);
      const msg = refusal
        ? `Model declined to generate updates: ${refusal}`
        : `Claude returned no updates. ${warnings.join("; ")}`;
      return res.status(502).json(errorResponse("updates_generation_empty", msg));
    }

    if (mode === "generate") {
      return res.status(200).json(
        successResponse({
          section: "updates",
          rows: items,
          warnings,
          token_usage: tokenUsage,
        })
      );
    }

    // legacy
    const insertRows = items.map((u) => ({
      podcast_id,
      x_handle: normalizedHandle,
      title: u.title || null,
      content: u.content,
      author_id: authorId,
    }));

    const serviceClient = createBackendServiceRoleClient();
    const { data: inserted, error: insertErr } = await serviceClient
      .from("nomination_updates").insert(insertRows).select("id");
    if (insertErr) {
      console.error("[admin/seed-nomination/updates] updates insert failed", insertErr);
      return res.status(500).json(errorResponse("updates_insert_failed", "Couldn't save the updates. Please try again."));
    }

    return res.status(200).json(
      successResponse({
        section: "updates",
        items_created: inserted?.length ?? 0,
        items_skipped: 0,
        warnings,
        token_usage: tokenUsage,
      })
    );
  } catch (error) {
    console.error("[seed-nomination/updates] Error:", error);
    return res.status(500).json(errorResponse("updates_generate_failed", "Couldn't generate updates. Please try again."));
  }
}
