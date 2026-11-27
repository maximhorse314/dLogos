// pages/api/v2/admin/seed-nomination/embedded-media.ts
//
// "What People Are Saying" — nomination-scoped embedded media (X posts +
// YouTube clips). Mirrors the V3 clips-highlights endpoint's LLM choice
// (Grok-4 + web_search + x_search) but writes nomination-scoped rows into
// podcast_embedded_media with show_on_nomination=true.
//
// Three modes:
//   legacy   — generate AND save in one call (per-section dialog, default)
//   generate — return rows for review/edit; no DB write
//   apply    — take edited rows, replace AI-seeded rows for this nomination

import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import OpenAI from "openai";
import {
  createBackendSupabaseClient,
  createBackendServiceRoleClient,
} from "@/services/backendAuthService";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { isDLogosEmail } from "@/utils/utils";
import { resolveNomineeIdentifier } from "@/admin-legacy/services/nomineeProfileService";
import { ApiResponse } from "@/types/api";
import { buildNominationContext } from "@/admin-legacy/utils/seedNomination/context";
import { getSeederProfileId } from "@/admin-legacy/utils/seedNomination/seeder";
import { countAiSeededRows, purgeAiSeededRows } from "@/admin-legacy/utils/seedNomination/idempotency";
import { resolveAuthorId } from "@/admin-legacy/utils/admin/resolveAuthorId";
import { buildPrompt } from "@/admin-legacy/utils/seedNomination/prompts/seedEmbeddedMedia";
import {
  parseEmbeddedMedia,
  extractRefusalReason,
  ApplyEmbeddedMediaSchema,
} from "@/admin-legacy/utils/seedNomination/parsers";

export const config = { maxDuration: 240 };

// Important: pass the key explicitly so the OpenAI SDK doesn't silently fall
// back to OPENAI_API_KEY (which then gets rejected by api.x.ai with a cryptic
// "Incorrect API key provided: sk***" error). Missing GROK_API_KEY is caught
// at request time below with a clearer message.
const grok = new OpenAI({
  apiKey: process.env.GROK_API_KEY ?? "missing",
  baseURL: "https://api.x.ai/v1",
});

const BodySchema = z.object({
  podcast_id: z.string().uuid(),
  x_handle: z.string().min(1),
  mode: z.enum(["legacy", "generate", "apply"]).optional().default("legacy"),
  force_regenerate: z.boolean().optional().default(false),
  prompt_override: z.string().optional(),
  item_count: z.number().int().min(1).max(20).optional().default(5),
  rows: ApplyEmbeddedMediaSchema.optional(),
  post_as_dlogos: z.boolean().optional(),
});

function inferAssetTypeFromUrl(url: string): "media" | "link" {
  // Both X posts and YouTube clips render as media embeds; everything else
  // (blog posts, Reddit threads) renders as a link card. Conservative default.
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes("x.com") || host.includes("twitter.com")) return "media";
    if (host.includes("youtube.com") || host.includes("youtu.be")) return "media";
    return "link";
  } catch {
    return "link";
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  if (req.method !== "POST") return res.status(405).json(errorResponse("Method not allowed"));

  const sec = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 10, windowMs: 60_000 },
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
  if (!adminEmail || !isDLogosEmail(adminEmail)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }
  if (!supabaseUserId) return res.status(401).json(errorResponse("Authentication required"));

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(errorResponse(`Invalid parameters: ${parsed.error.message}`));
  }
  const { podcast_id, x_handle, mode, force_regenerate, prompt_override, item_count, rows, post_as_dlogos } = parsed.data;
  // Resolve the identifier (profile slug or x_handle) to an EXISTING profile and
  // use its canonical handle. Never fabricate a handle from raw input — unknown
  // handles auto-create bogus reserved profiles via the sync triggers.
  const nomineeProfile = await resolveNomineeIdentifier(x_handle);
  if (!nomineeProfile) return res.status(404).json(errorResponse(`No speaker profile found for "${x_handle}"`));
  const normalizedHandle = nomineeProfile.x_handle;
  if (!normalizedHandle) return res.status(400).json(errorResponse("This speaker has no X handle; handle-keyed seeding is not supported for X-less profiles"));

  // Apply mode doesn't need Grok — it just inserts edited rows. Only block
  // generate/legacy when the key is missing.
  if ((mode === "generate" || mode === "legacy") && !process.env.GROK_API_KEY) {
    return res.status(500).json(errorResponse(
      "GROK_API_KEY is not set. Add it to .env.local — it's the same key V3 clips-highlights uses (https://console.x.ai)."
    ));
  }

  try {
    const seederId = await getSeederProfileId(supabase);
    const authorId = await resolveAuthorId(supabase, post_as_dlogos, supabaseUserId);
    // seederId (not authorId) is the idempotency key: re-runs should only purge
    // AI-seeded rows, not admin-authored ones.
    // AI-seeded nomination embedded media is discriminated by
    // (podcast_id, x_handle, show_on_nomination=true, creator_id=seederId).
    // Human-added rows (different creator_id, or a different show_on_* flag)
    // are untouched.
    const idempotencyMatch: Record<string, string | boolean> = {
      podcast_id,
      x_handle: normalizedHandle,
      show_on_nomination: true,
      creator_id: seederId,
    };

    // ---- mode=apply -------------------------------------------------------
    if (mode === "apply") {
      if (!rows || rows.length === 0) {
        return res.status(400).json(errorResponse("apply mode requires non-empty rows"));
      }
      // Apply IS replace — purge prior AI-seeded rows so re-seeding doesn't
      // accumulate, and the order column on the new rows matches the admin's
      // edited list.
      await purgeAiSeededRows({
        supabase,
        table: "podcast_embedded_media",
        // purgeAiSeededRows expects string-only match; coerce booleans.
        match: idempotencyMatch as unknown as Record<string, string>,
      });

      const now = new Date().toISOString();
      const insertRows = rows.map((m, idx) => ({
        podcast_id,
        x_handle: normalizedHandle,
        asset_url: m.url,
        description: m.description,
        order: idx,
        status: "approved" as const,
        creator_id: authorId,
        approver_id: authorId,
        approved_at: now,
        show_on_podcast: false,
        show_on_speaker: false,
        show_on_nomination: true,
        asset_type: inferAssetTypeFromUrl(m.url),
      }));

      const serviceClient = createBackendServiceRoleClient();
      const { data: inserted, error: insertErr } = await serviceClient
        .from("podcast_embedded_media").insert(insertRows).select("id");
      if (insertErr) {
        console.error("[admin/seed-nomination/embedded-media] embedded media insert failed", insertErr);
        return res.status(500).json(errorResponse("embedded_media_insert_failed", "Couldn't save the media. Please try again."));
      }
      return res.status(200).json(
        successResponse({
          section: "embedded_media",
          items_created: inserted?.length ?? 0,
          items_skipped: 0,
        })
      );
    }

    // ---- mode=legacy or mode=generate ------------------------------------
    const existingCount = await countAiSeededRows({
      supabase,
      table: "podcast_embedded_media",
      match: idempotencyMatch as unknown as Record<string, string>,
    });
    if (existingCount > 0 && !force_regenerate) {
      return res.status(200).json(
        successResponse({
          section: "embedded_media",
          items_created: 0,
          items_skipped: existingCount,
          skipped: true,
        })
      );
    }
    if (force_regenerate && existingCount > 0 && mode === "legacy") {
      await purgeAiSeededRows({
        supabase,
        table: "podcast_embedded_media",
        match: idempotencyMatch as unknown as Record<string, string>,
      });
    }

    const ctx = await buildNominationContext({
      supabase,
      podcastId: podcast_id,
      normalizedXHandle: normalizedHandle,
    });

    console.log(`[seed-nomination/embedded-media] Generating (${mode}) for ${normalizedHandle} on ${ctx.podcast.name}`);

    const prompt = prompt_override || buildPrompt(ctx, item_count);

    // Grok-4 + web_search + x_search — same configuration as
    // /api/v2/admin/seed-page/clips-highlights. x_search is what makes finding
    // real X posts viable (Claude has no equivalent).
    const response = await grok.responses.create({
      model: "grok-4",
      input: prompt,
      tools: [
        { type: "web_search" },
        { type: "x_search" },
      ],
    } as any);

    const text = response.output_text?.trim() ?? "";
    const usage = (response as any).usage;
    const tokenUsage = usage ? {
      prompt_tokens: usage.input_tokens ?? usage.prompt_tokens ?? 0,
      completion_tokens: usage.output_tokens ?? usage.completion_tokens ?? 0,
      total_tokens: usage.total_tokens ??
        ((usage.input_tokens ?? usage.prompt_tokens ?? 0) +
         (usage.output_tokens ?? usage.completion_tokens ?? 0)),
    } : null;

    const { items, warnings } = parseEmbeddedMedia(text);
    if (items.length === 0) {
      console.error("[seed-nomination/embedded-media] Empty parse — raw Grok output:", {
        textLength: text.length,
        tokenUsage,
        warnings,
        rawText: text,
      });
      const refusal = extractRefusalReason(text);
      const msg = refusal
        ? `Model declined to generate embedded media: ${refusal}`
        : `Grok returned no media. ${warnings.join("; ")}`;
      return res.status(502).json(errorResponse("embedded_media_generation_empty", msg));
    }

    if (mode === "generate") {
      return res.status(200).json(
        successResponse({
          section: "embedded_media",
          rows: items,
          warnings,
          token_usage: tokenUsage,
        })
      );
    }

    // legacy: insert and return counts
    const now = new Date().toISOString();
    const insertRows = items.map((m, idx) => ({
      podcast_id,
      x_handle: normalizedHandle,
      asset_url: m.url,
      description: m.description,
      order: idx,
      status: "approved" as const,
      creator_id: authorId,
      approver_id: authorId,
      approved_at: now,
      show_on_podcast: false,
      show_on_speaker: false,
      show_on_nomination: true,
      asset_type: inferAssetTypeFromUrl(m.url),
    }));

    const serviceClient = createBackendServiceRoleClient();
    const { data: inserted, error: insertErr } = await serviceClient
      .from("podcast_embedded_media").insert(insertRows).select("id");
    if (insertErr) {
      console.error("[admin/seed-nomination/embedded-media] embedded media insert failed", insertErr);
      return res.status(500).json(errorResponse("embedded_media_insert_failed", "Couldn't save the media. Please try again."));
    }

    return res.status(200).json(
      successResponse({
        section: "embedded_media",
        items_created: inserted?.length ?? 0,
        items_skipped: 0,
        warnings,
        token_usage: tokenUsage,
      })
    );
  } catch (error) {
    console.error("[seed-nomination/embedded-media] Error:", error);
    return res.status(500).json(
      errorResponse("embedded_media_generate_failed", "Couldn't generate media. Please try again.")
    );
  }
}
