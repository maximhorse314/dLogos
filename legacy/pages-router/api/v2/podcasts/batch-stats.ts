import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";

/**
 * GET /api/v2/podcasts/batch-stats?slugs=slug1,slug2,slug3
 *
 * Returns podcast IDs, nomination counts, and vote counts for multiple slugs
 * in a single request — replaces the 3-step waterfall per similar pod card.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const { slugs } = req.query;
  if (!slugs || typeof slugs !== "string") {
    return res.status(400).json(errorResponse("slugs query parameter is required"));
  }

  const slugList = slugs.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10);
  if (slugList.length === 0) {
    return res.status(400).json(errorResponse("No valid slugs provided"));
  }

  try {
    const supabase = createBackendSupabaseClient();

    // Step 1: Resolve slugs → podcast records
    const { data: podcasts, error: podcastError } = await supabase
      .from("podcasts")
      .select("id, slug, name")
      .in("slug", slugList);

    if (podcastError) {
      console.error("batch-stats: podcast lookup failed", podcastError);
      return res.status(500).json(errorResponse("Failed to fetch podcasts"));
    }

    if (!podcasts || podcasts.length === 0) {
      return res.json(successResponse({ stats: {} }));
    }

    const podcastIds = podcasts.map((p) => p.id);

    // Step 2+3: Fetch nomination counts and vote counts in parallel
    const nomPromises = podcastIds.map(async (pid) => {
      const { count } = await supabase
        .from("podcast_nomination_votes")
        .select("x_handle", { count: "exact", head: true })
        .eq("podcast_id", pid);
      return { podcast_id: pid, value: count ?? 0 };
    });

    const votePromises = podcastIds.map(async (pid) => {
      const { count } = await supabase
        .from("nomination_signatures")
        .select("*", { count: "exact", head: true })
        .eq("podcast_id", pid);
      return { podcast_id: pid, value: count ?? 0 };
    });

    const [nomResults, voteResults] = await Promise.all([
      Promise.all(nomPromises),
      Promise.all(votePromises),
    ]);

    // Merge results
    const nomMap = new Map<string, number>();
    const voteMap = new Map<string, number>();
    for (const r of nomResults) nomMap.set(r.podcast_id, r.value);
    for (const r of voteResults) voteMap.set(r.podcast_id, r.value);

    // Build response keyed by slug
    const stats: Record<string, { id: string; nominations: number; votes: number }> = {};
    for (const podcast of podcasts) {
      stats[podcast.slug] = {
        id: podcast.id,
        nominations: nomMap.get(podcast.id) ?? 0,
        votes: voteMap.get(podcast.id) ?? 0,
      };
    }

    // Cache for 5 minutes
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return res.json(successResponse({ stats }));
  } catch (error) {
    console.error("batch-stats error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
