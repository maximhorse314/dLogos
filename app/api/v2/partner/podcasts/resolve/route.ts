import { z } from "zod";
import { AppError, isAppError } from "@/lib/errors";
import { guardRequest, ok, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { isStatementTimeout } from "@/lib/api/postgrestErrors";
import { FEED_URL_MAX_LENGTH, findPodcastByFeedUrl } from "@/services/podcastCatalog/feedUrl";
import { PARTNER, parsePartnerInput, partnerFailure, partnerMethodNotAllowed, partnerPreflight, requirePartner } from "../../episodes/_lib/partner";

/**
 * GET /api/v2/partner/podcasts/resolve?rss_url=<feed url>
 *
 * "Which dLogos podcast is this RSS feed?": the id and slug that /api/v2/partner/episodes/process
 * takes as `podcast.id` / `podcast.slug`, so a caller that only holds a feed can reach the
 * transcript pipeline. Read-only and unmetered: nothing is enqueued or created, and the feed is
 * never fetched (`services/podcastCatalog/feedUrl.ts`). A feed we do not carry is a 404
 * `podcast_not_found`; a database timeout is a 503 `temporarily_unavailable`, never a false 404.
 */

const Query = z.object({ rss_url: z.string().min(1).max(FEED_URL_MAX_LENGTH) });

export const OPTIONS = partnerPreflight;
export const HEAD = partnerMethodNotAllowed;
export const POST = partnerMethodNotAllowed;
export const PUT = partnerMethodNotAllowed;
export const PATCH = partnerMethodNotAllowed;
export const DELETE = partnerMethodNotAllowed;

export async function GET(request: Request) {
  try {
    await guardRequest(request, { ...PARTNER, methods: ["GET"] });
    await requirePartner(request);
    const { rss_url } = parsePartnerInput(Query, Object.fromEntries(new URL(request.url).searchParams), "invalid_query", "Send ?rss_url=<the podcast's RSS feed URL>.");
    const { data: lookup } = await callService(findPodcastByFeedUrl, rss_url);
    if (lookup.kind !== "found") {
      const invalid = lookup.kind === "invalid";
      const error = new AppError(invalid ? "invalid_rss_url" : "podcast_not_found");
      error.userMessage = invalid ? "rss_url must be an http(s) URL." : "No podcast in our catalog uses that RSS feed.";
      throw error;
    }
    const { id, slug, name, feed_url } = lookup.podcast;
    return toResponse(ok({ data: { podcast_id: id, slug, name, feed_url }, message: "Use podcast_id or slug as `podcast` in POST /api/v2/partner/episodes/process." }));
  } catch (error) {
    // A failed read reaches here as callService's `internal` (already reported) holding the driver error.
    const timedOut = isAppError(error) && error.code === "internal" && isStatementTimeout(error.cause);
    return partnerFailure(error, timedOut ? "temporarily_unavailable" : "internal_error");
  }
}
