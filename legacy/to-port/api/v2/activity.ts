import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { loadGlobalActivity, type GlobalActivityData } from "@/services/globalActivity";

/**
 * GET /api/v2/activity
 *
 * Returns recent activity across ALL podcasts (votes, topics, questions).
 * Used to power the live activity ticker on the explore landing page.
 *
 * Query Parameters:
 * - limit: Number of activities to return (default: 30, max: 100)
 * - offset: Number of activities to skip for pagination (default: 0)
 * - type: Filter by activity type (vote, topic, question) — optional
 * - diversify: When "true", returns a randomized + diversified sample across a
 *   wider time window with a 70/30 vote-to-topic-or-question ratio and a
 *   per-actor cap. Used by the live ticker so it doesn't keep replaying the
 *   same handful of recent voters. The modal continues to use the default
 *   chronological mode so its offset-based pagination stays coherent.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<GlobalActivityData>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendServiceRoleClient();
  const limit = Math.min(parseInt(req.query.limit as string, 10) || 30, 100);
  const offset = Math.max(parseInt(req.query.offset as string, 10) || 0, 0);
  const typeFilter = req.query.type as string | undefined;
  const diversify = req.query.diversify === "true" && offset === 0 && !typeFilter;
  // Optional: scope the activity stream to a single podcast. Accepts UUID; values
  // that don't look like UUIDs are ignored so we degrade to the global stream
  // rather than return an error.
  const rawPodcastId = req.query.podcast_id;
  const podcastId =
    typeof rawPodcastId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawPodcastId)
      ? rawPodcastId
      : undefined;

  // Allow CDN/browser to serve stale for 10s, revalidate in background. In
  // diversify mode each request re-rolls the random sample, so we shorten the
  // shared cache window — otherwise everyone hitting the CDN within 10s would
  // see the same sample, which defeats the point.
  res.setHeader(
    "Cache-Control",
    diversify
      ? "public, s-maxage=5, stale-while-revalidate=15"
      : "public, s-maxage=10, stale-while-revalidate=30",
  );
  //
  // A CONSEQUENCE WORTH NAMING NOW THAT MONEY ROWS RIDE THIS FEED: the shared
  // cache means a REVOKED pledge can stay visible for up to 10 seconds after the
  // revocation lands, so `docs/features/pledging/architecture.md`'s "removal is free" is
  // only approximately true for this surface. It is a bounded window on a public
  // feed rather than anything that affects the money, and shortening it would
  // cost every reader a fresh render of a feed that changes by the minute.

  const result = await loadGlobalActivity(supabase, {
    limit,
    offset,
    type: typeFilter,
    diversify,
    podcastId,
  });
  return sendServiceResult(res, result);
}
