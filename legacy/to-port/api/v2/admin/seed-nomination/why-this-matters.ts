// pages/api/v2/admin/seed-nomination/why-this-matters.ts
//
// Three modes:
//   legacy   — proxy to /api/v2/admin/why-this-matters/generate (generate+save in one shot)
//   generate — proxy to /generate with dry_run=true; returns content for review/edit
//   apply    — take edited content from body and upsert to podcast_nomination_metadata
//
// The aggregate seeding modal (Pass 1) uses generate then apply. Per-section
// dialogs still call without a mode (legacy) until Pass 2 wires them up.

import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { isDLogosEmail } from "@/utils/utils";
import { resolveNomineeIdentifier } from "@/admin-legacy/services/nomineeProfileService";
import { ApiResponse } from "@/types/api";
import { INTERNAL_API_IDENTIFIER } from "@/constants";
import { ApplyWtmSchema } from "@/admin-legacy/utils/seedNomination/parsers";

export const config = { maxDuration: 240 };

const BodySchema = z.object({
  podcast_id: z.string().uuid(),
  x_handle: z.string().min(1),
  mode: z.enum(["legacy", "generate", "apply"]).optional().default("legacy"),
  force_regenerate: z.boolean().optional().default(false),
  // apply mode only — edited content the admin committed.
  why_this_matters: ApplyWtmSchema.optional(),
  // Accepted for wire-format consistency with other seed-nomination endpoints,
  // but ignored here — `podcast_nomination_metadata` has no author column.
  post_as_dlogos: z.boolean().optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 20, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(errorResponse(`Invalid parameters: ${parsed.error.message}`));
  }
  const { podcast_id, x_handle, mode, force_regenerate, why_this_matters } = parsed.data;
  // Resolve the identifier (profile slug or x_handle) to an EXISTING profile and
  // use its canonical handle. Never fabricate a handle from raw input — unknown
  // handles auto-create bogus reserved profiles via the sync triggers.
  const nomineeProfile = await resolveNomineeIdentifier(x_handle);
  if (!nomineeProfile) return res.status(404).json(errorResponse(`No speaker profile found for "${x_handle}"`));
  const normalizedHandle = nomineeProfile.x_handle;
  if (!normalizedHandle) return res.status(400).json(errorResponse("This speaker has no X handle; handle-keyed seeding is not supported for X-less profiles"));

  // ---- mode=apply ---------------------------------------------------------
  if (mode === "apply") {
    if (!why_this_matters) {
      return res.status(400).json(errorResponse("apply mode requires why_this_matters"));
    }

    // Admin check (mirrors the upstream /generate endpoint's gate)
    const supabase = createBackendSupabaseClient(req);
    let adminEmail: string | undefined;
    try {
      const { supabaseUserId, email } = await getDeepAuthUserIds(req);
      adminEmail = email;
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

    const { error: saveError } = await supabase
      .from("podcast_nomination_metadata")
      .upsert(
        {
          podcast_id,
          x_handle: normalizedHandle,
          why_this_matters,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "podcast_id,x_handle" }
      );
    if (saveError) {
      console.error("[admin/seed-nomination/why-this-matters] why this matters save failed", saveError);
      return res.status(500).json(errorResponse("why_this_matters_save_failed", "Couldn't save the content. Please try again."));
    }

    return res.status(200).json(
      successResponse({
        section: "why_this_matters",
        items_created: 1,
        items_skipped: 0,
        why_this_matters,
      })
    );
  }

  // ---- mode=legacy or mode=generate (both proxy to /generate) -------------
  // generate mode adds dry_run=true so the upstream skips the DB write and
  // always produces fresh content (we want a clean review every time).
  const isGenerateOnly = mode === "generate";
  const upstreamBody = {
    podcast_id,
    x_handle: normalizedHandle,
    force_regenerate: isGenerateOnly ? true : force_regenerate,
    ...(isGenerateOnly ? { dry_run: true } : {}),
  };

  const origin = `http://${req.headers.host}`;
  try {
    const upstream = await fetch(`${origin}/api/v2/admin/why-this-matters/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // Server-to-server: default Node UA ("node") trips detectBot in apiSecurity.
        "User-Agent": INTERNAL_API_IDENTIFIER,
        Authorization: req.headers.authorization || "",
        Cookie: req.headers.cookie || "",
      },
      body: JSON.stringify(upstreamBody),
    });
    const payload = await upstream.json();
    if (!upstream.ok || !payload.success) {
      return res.status(upstream.status).json(errorResponse(payload.error || "why_this_matters_generation_failed", payload.message));
    }

    if (isGenerateOnly) {
      // Generate-only response shape — modal renders this in WTMReview, then
      // sends the (possibly edited) content back via mode=apply.
      return res.status(200).json(
        successResponse({
          section: "why_this_matters",
          why_this_matters: payload.data?.why_this_matters,
          token_usage: null,
        })
      );
    }

    // legacy: uniform shape with item counts (matches the other 4 endpoints)
    return res.status(200).json(
      successResponse({
        section: "why_this_matters",
        items_created: payload.data?.generated ? 1 : 0,
        items_skipped: payload.data?.generated ? 0 : 1,
        why_this_matters: payload.data?.why_this_matters,
        token_usage: null,
      })
    );
  } catch (error) {
    console.error("[seed-nomination/why-this-matters] Error:", error);
    return res.status(500).json(
      errorResponse("why_this_matters_proxy_failed", "Couldn't generate the content. Please try again.")
    );
  }
}
