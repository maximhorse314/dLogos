import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { partnerAuth } from "../../_lib/partnerAuth";
import { FEED_URL_MAX_LENGTH, findPodcastByFeedUrl } from "@/services/podcastCatalog/feedUrl";
import { getDb } from "@/db/client";
import { isStatementTimeout } from "@/lib/api/postgrestErrors";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/partner/podcasts/resolve?rss_url=<feed url>
 *
 * "Which dLogos podcast is this RSS feed?" - returns the id and slug that
 * /api/v2/partner/episodes/process takes as `podcast.id` / `podcast.slug`, so a
 * caller that only holds a feed can reach the transcript pipeline.
 *
 * Read-only and unmetered: nothing is enqueued, nothing is created, and the
 * feed is never fetched (see lib/podcast/feedUrl.ts). A feed we do not carry is
 * a 404 `podcast_not_found`; adding podcasts is an admin job, not a partner one.
 * A database timeout is a 503 `temporarily_unavailable`, never a false 404.
 */

const Query = z.object({ rss_url: z.string().min(1).max(FEED_URL_MAX_LENGTH) });

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("method_not_allowed", "Method not allowed."));
  }

  const auth = await partnerAuth(req.headers.authorization);
  if (!("token" in auth)) {
    return res.status(auth.status).json(errorResponse(auth.error, auth.message));
  }

  const parsed = Query.safeParse(req.query);
  if (!parsed.success) {
    return res
      .status(400)
      .json(errorResponse("invalid_query", "Send ?rss_url=<the podcast's RSS feed URL>."));
  }

  try {
    const result = await findPodcastByFeedUrl(await getDb(), parsed.data.rss_url);

    if (result.kind === "invalid") {
      return res
        .status(400)
        .json(errorResponse("invalid_rss_url", "rss_url must be an http(s) URL."));
    }
    if (result.kind === "none") {
      return res
        .status(404)
        .json(
          errorResponse("podcast_not_found", "No podcast in our catalog uses that RSS feed.")
        );
    }

    const { id, slug, name, feed_url } = result.podcast;
    return res.status(200).json(
      successResponse(
        { podcast_id: id, slug, name, feed_url },
        "Use podcast_id or slug as `podcast` in POST /api/v2/partner/episodes/process."
      )
    );
  } catch (error) {
    console.error("[partner podcasts/resolve] failed", error);
    if (isStatementTimeout(error)) {
      return res
        .status(503)
        .json(
          errorResponse(
            "temporarily_unavailable",
            "We could not complete that request right now. Please try again shortly."
          )
        );
    }
    return res
      .status(500)
      .json(errorResponse("internal_error", "Something went wrong. Please try again."));
  }
}
