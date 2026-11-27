import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";

// ============================================================================
// Spotlight Nomination API
// GET: Returns a single hardcoded "spotlight" nomination — Michael Saylor on JRE.
// Directly queries nomination_signatures + profiles + podcasts so it
// always returns data regardless of trending rank.
// ============================================================================

const SPOTLIGHT_X_HANDLE = "saylor";
const SPOTLIGHT_PODCAST_SLUG = "the-joe-rogan-experience-684639a4";

// Fallback data used when profiles doesn't have a row for Saylor.
// This keeps the card populated on fresh dev environments. Image URL is the
// same Twitter profile photo that's already proxied + cached on prod's
// /profiles/saylor page (verified live via dlogos.xyz). Using this URL means
// the spotlight card matches the avatar shown on Saylor's profile page.
const SAYLOR_FALLBACK_NOMINEE = {
  id: "static-saylor",
  x_handle: "@saylor",
  first_name: "Michael",
  last_name: "Saylor",
  image_url: "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg",
  bio: "Executive Chairman of MicroStrategy. Bitcoin advocate.",
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  // Service-role so RLS doesn't block aggregated reads
  const supabase = createBackendServiceRoleClient();

  try {
    // ── 1. Resolve podcast by slug ──────────────────────────────────────────
    const { data: podcast, error: podcastError } = await supabase
      .from("podcasts")
      .select("id, name, slug, image_url")
      .eq("slug", SPOTLIGHT_PODCAST_SLUG)
      .single();

    if (podcastError || !podcast) {
      return res.status(404).json(errorResponse("Spotlight podcast not found"));
    }

    // ── 2. Aggregate votes from nomination_signatures ───────────────────────
    // x_handle storage drifts: nomination_signatures stores "@saylor"
    // (with @-prefix), other nomination tables may store "saylor" (no @).
    // Per the canonical-handle memory, normalize defensively by matching
    // BOTH forms via .or() with case-insensitive equality.
    const canonicalHandle = `@${SPOTLIGHT_X_HANDLE.replace(/^@/, "")}`;
    const orFilter = `x_handle.ilike.${canonicalHandle}`; // stored handles are canonical @lowercase

    const { data: sigRows, error: sigError } = await supabase
      .from("nomination_signatures")
      .select("id, created_at")
      .eq("podcast_id", podcast.id)
      .or(orFilter); // matches "@saylor" and "saylor" (case-insensitive)

    if (sigError) {
      console.error("[spotlight] nomination_signatures error:", sigError);
      return res.status(500).json(errorResponse("Failed to fetch vote count"));
    }

    const votesCount = sigRows?.length ?? 0;
    const firstSignedAt = sigRows?.length
      ? sigRows.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())[0].created_at
      : new Date().toISOString();
    const latestSignedAt = sigRows?.length
      ? sigRows.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0].created_at
      : new Date().toISOString();

    // ── 3. Resolve nominee profile ──────────────────────────────────────────
    // profiles is the consolidated identity table. Use the speaker-discovery
    // filter so both claimed KOLs (node_type='kol') and unclaimed scraped
    // profiles (profile_type='reserved') are matched. maybeSingle() so a
    // missing row is null rather than an error.
    const { data: nominee } = await supabase
      .from("profiles")
      .select("id, x_handle, first_name, last_name, image_url, bio")
      .or(`x_handle.ilike.${canonicalHandle}`)
      .or("profile_type.eq.reserved,node_type.eq.kol")
      .limit(1)
      .maybeSingle();

    // ── 4. Compose response ─────────────────────────────────────────────────
    const nomination = {
      x_handle: canonicalHandle,
      votes_count: votesCount,
      votes_count_period: votesCount,
      signatures_count: votesCount,
      signatures_count_period: votesCount,
      podcast_count: 1,
      first_signed_at: firstSignedAt,
      latest_signed_at: latestSignedAt,
      top_podcast_id: podcast.id,
      nominee: nominee ?? SAYLOR_FALLBACK_NOMINEE,
      podcast: {
        id: podcast.id,
        name: podcast.name,
        slug: podcast.slug,
        image_url: podcast.image_url,
      },
    };

    // Cache for 2 minutes at the edge — vote counts change but don't need to
    // be real-time for a featured spotlight card.
    res.setHeader("Cache-Control", "public, s-maxage=120, stale-while-revalidate=300");
    return res.status(200).json(successResponse({ nomination }));
  } catch (err) {
    console.error("[spotlight] unexpected error:", err);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
