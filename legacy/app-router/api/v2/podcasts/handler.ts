import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import {
  createBackendSupabaseClient,
  createBackendServiceRoleClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { transformDbToPodcast, isDLogosEmail } from "@/utils/utils";
import { Podcast, SECTION_IDS } from "@/interfaces/podcast";
import { PodcastQueryParamsSchema, CreatePodcastSchema } from "@/schemas/podcast";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { getElasticsearchClient } from "@/services/elasticsearchClient";
import { indexPodcast, isElasticsearchAvailable } from "@/services/elasticsearchService";
import { runInBackground } from "@/services/opsRunner/runInBackground";
import { createServerTiming } from "@/utils/serverTiming";
import { imageUrlOr } from "@/lib/images/renderable";
import {
  getPodcastBySlug,
  listFeaturedPodcasts,
  listPodcasts,
  searchPodcasts,
} from "@/services/podcastCatalog";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { withoutHiddenCounts } from "@/app/_shared/lib/hiddenNominations";

// POST (create) and PATCH (update) moved to /admin's route: legacy/to-port/api/v2/admin/podcasts/index.ts.

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ podcast: Podcast; } | { podcasts: Podcast[]; pagination: any }>>
) {
  const timing = createServerTiming();
  // Apply security for public podcast listing
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  try {
    // Validate query parameters using Zod schema
    const validationResult = PodcastQueryParamsSchema.safeParse(req.query);

    if (!validationResult.success) {
      const errorMessage = validationResult.error.issues
        .map(issue => `${issue.path.join(".")}: ${issue.message}`)
        .join(", ");
      return res.status(400).json(errorResponse(`Invalid query parameters: ${errorMessage}`));
    }

    const {
      search,
      category,
      slug,
      page: pageNum,
      limit: limitNum,
      sort_by: sortBy,
      days,
      is_featured: isFeatured,
    } = validationResult.data;

    // Initialize Supabase client
    const supabase = createBackendSupabaseClient();

    if (slug) {
      const result = await getPodcastBySlug(supabase, slug);
      if (result.body.success) {
        res.setHeader("Cache-Control", "public, s-maxage=120, stale-while-revalidate=60");
      }
      return sendServiceResult(res, result);
    } else if (isFeatured) {
      const result = await listFeaturedPodcasts(supabase, { limit: limitNum, page: pageNum });
      if (result.body.success) {
        res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=60");
      }
      return sendServiceResult(res, result);
    } else if (search) {
      const result = await searchPodcasts(supabase, { search, category, limit: limitNum, page: pageNum, timing });
      // Only an Elasticsearch answer is cached; the ES-unavailable fallback is not.
      if (result.body.success && result.source === "elasticsearch") {
        res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=30");
        res.setHeader("Server-Timing", timing.header());
      }
      return sendServiceResult(res, result);
    } else {
      const result = await listPodcasts(supabase, { sortBy, days, limit: limitNum, page: pageNum });
      // A hidden nomination is in no public list and no count (docs/routes/browse-indexes.md).
      const data = result.body.success ? result.body.data : null;
      if (data) {
        const byVotes = sortBy === "votes_count" || sortBy === "votes_count_period";
        data.podcasts = await withoutHiddenCounts<Podcast>(data.podcasts, "podcast", {
          fields: { votes: "votes_count", window: "votes_count_period", pairs: "nominations_count" },
          windowDays: days ?? null,
          dropEmpty: byVotes,
          sortKey: byVotes ? sortBy : undefined,
        });
      }
      // An empty page goes out uncached.
      if (result.body.success && result.body.data?.podcasts.length) {
        res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=60");
      }
      return sendServiceResult(res, result);
    }
  } catch (error) {
    console.error("Error in podcasts API:", error);
    return res.status(500).json(errorResponse("podcasts_fetch_failed"));
  }
}
