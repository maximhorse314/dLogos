// pages/api/v2/admin/seed-nomination/seed-comments.ts
//
// Three modes (see topics-questions.ts for the pattern):
//   legacy   — generate AND save in one call
//   generate — return rows for review/edit
//   apply    — take edited rows, purge, insert under the pinned topic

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
import { SYSTEM, buildUser } from "@/admin-legacy/utils/seedNomination/prompts/seedComments";
import {
  parseSeedComments,
  extractRefusalReason,
  ApplySeedCommentsSchema,
} from "@/admin-legacy/utils/seedNomination/parsers";
import { resolveAuthorId } from "@/admin-legacy/utils/admin/resolveAuthorId";

export const config = { maxDuration: 180 };

const PINNED_TOPIC_TITLE = "What People Are Saying";

const BodySchema = z.object({
  podcast_id: z.string().uuid(),
  x_handle: z.string().min(1),
  mode: z.enum(["legacy", "generate", "apply"]).optional().default("legacy"),
  force_regenerate: z.boolean().optional().default(false),
  prompt_override: z.string().optional(),
  rows: ApplySeedCommentsSchema.optional(),
  post_as_dlogos: z.boolean().optional(),
});

async function getOrCreatePinnedTopic(args: {
  supabase: ReturnType<typeof createBackendSupabaseClient>;
  podcastId: string;
  normalizedHandle: string;
  seederId: string;
}): Promise<string> {
  const { supabase, podcastId, normalizedHandle, seederId } = args;
  const { data: existing } = await supabase
    .from("topics")
    .select("id")
    .eq("podcast_id", podcastId)
    .eq("speaker_x_handle", normalizedHandle)
    .eq("title", PINNED_TOPIC_TITLE)
    .eq("source", "ai")
    .limit(1);
  if (existing && existing.length > 0) return existing[0].id;

  const serviceClient = createBackendServiceRoleClient();
  const { data: created, error } = await serviceClient
    .from("topics")
    .insert({
      type: "statement",
      title: PINNED_TOPIC_TITLE,
      description: null,
      nomination_id: null,
      podcast_id: podcastId,
      speaker_x_handle: normalizedHandle,
      creator_id: seederId,
      source: "ai",
    })
    .select("id")
    .single();
  if (error || !created) throw new Error(`Failed to create pinned topic: ${error?.message}`);
  return created.id;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  if (req.method !== "POST") return res.status(405).json(errorResponse("Method not allowed"));

  const sec = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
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
  if (!adminAuthUid) return res.status(401).json(errorResponse("Authentication required"));
  if (!adminEmail || !isDLogosEmail(adminEmail)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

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
    const seederId = await getSeederProfileId(supabase);
    // authorId drives which profile id is written on topic_comments rows.
    // Toggle ON (or omitted) → @dlogosxyz seeder. Toggle OFF → calling admin's profile.
    const authorId = await resolveAuthorId(supabase, post_as_dlogos, adminAuthUid);
    // Pinned topic stays authored by @dlogosxyz regardless of the toggle —
    // the topic itself is platform infrastructure, not admin-authored content.
    const pinnedTopicId = await getOrCreatePinnedTopic({
      supabase, podcastId: podcast_id, normalizedHandle, seederId,
    });
    const commentsMatch = { topic_id: pinnedTopicId, author_id: seederId };

    // ---- mode=apply -------------------------------------------------------
    if (mode === "apply") {
      if (!rows || rows.length === 0) {
        return res.status(400).json(errorResponse("apply mode requires non-empty rows"));
      }
      await purgeAiSeededRows({ supabase, table: "topic_comments", match: commentsMatch });

      const insertRows = rows.map((c) => ({
        topic_id: pinnedTopicId,
        parent_id: null,
        author_id: authorId,
        content: c.content,
      }));

      const serviceClient = createBackendServiceRoleClient();
      const { data: inserted, error: insertErr } = await serviceClient
        .from("topic_comments").insert(insertRows).select("id");
      if (insertErr) {
        console.error("[admin/seed-nomination/seed-comments] comments insert failed", insertErr);
        return res.status(500).json(errorResponse("comments_insert_failed", "Couldn't save the comments. Please try again."));
      }
      return res.status(200).json(
        successResponse({
          section: "seed_comments",
          items_created: inserted?.length ?? 0,
          items_skipped: 0,
          pinned_topic_id: pinnedTopicId,
        })
      );
    }

    // ---- mode=legacy or mode=generate ------------------------------------
    const existingCount = await countAiSeededRows({ supabase, table: "topic_comments", match: commentsMatch });
    if (existingCount > 0 && !force_regenerate) {
      return res.status(200).json(
        successResponse({
          section: "seed_comments",
          items_created: 0,
          items_skipped: existingCount,
          skipped: true,
        })
      );
    }
    if (force_regenerate && existingCount > 0 && mode === "legacy") {
      await purgeAiSeededRows({ supabase, table: "topic_comments", match: commentsMatch });
    }

    const ctx = await buildNominationContext({ supabase, podcastId: podcast_id, normalizedXHandle: normalizedHandle });

    console.log(`[seed-nomination/seed-comments] Generating (${mode}) for ${normalizedHandle} on ${ctx.podcast.name}`);

    const { text, tokenUsage } = await createClaudeCompletion({
      system: SYSTEM,
      user: parsed.data.prompt_override || buildUser(ctx),
      webSearch: false,
    });

    const { items, warnings } = parseSeedComments(text);
    if (items.length === 0) {
      console.error("[seed-nomination/seed-comments] Empty parse — raw Claude output:", {
        textLength: text.length,
        tokenUsage,
        warnings,
        rawText: text,
      });
      const refusal = extractRefusalReason(text);
      const msg = refusal
        ? `Model declined to generate seed comments: ${refusal}`
        : `Claude returned no usable comments. ${warnings.join("; ")}`;
      return res.status(502).json(errorResponse("comments_generation_empty", msg));
    }

    if (mode === "generate") {
      return res.status(200).json(
        successResponse({
          section: "seed_comments",
          rows: items,
          pinned_topic_id: pinnedTopicId,
          warnings,
          token_usage: tokenUsage,
        })
      );
    }

    // legacy
    const insertRows = items.map((c) => ({
      topic_id: pinnedTopicId,
      parent_id: null,
      author_id: authorId,
      content: c.content,
    }));

    const serviceClient = createBackendServiceRoleClient();
    const { data: inserted, error: insertErr } = await serviceClient
      .from("topic_comments").insert(insertRows).select("id");
    if (insertErr) {
      console.error("[admin/seed-nomination/seed-comments] comments insert failed", insertErr);
      return res.status(500).json(errorResponse("comments_insert_failed", "Couldn't save the comments. Please try again."));
    }

    return res.status(200).json(
      successResponse({
        section: "seed_comments",
        items_created: inserted?.length ?? 0,
        items_skipped: 0,
        pinned_topic_id: pinnedTopicId,
        warnings,
        token_usage: tokenUsage,
      })
    );
  } catch (error) {
    console.error("[seed-nomination/seed-comments] Error:", error);
    return res.status(500).json(errorResponse("comments_generate_failed", "Couldn't generate comments. Please try again."));
  }
}
