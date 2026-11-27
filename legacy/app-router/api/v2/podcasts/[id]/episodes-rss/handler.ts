import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import {
  createBackendSupabaseClient,
} from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { parseRssFeed } from "@/admin-legacy/lib/episodes/rssParser";
import type { RssEpisode } from "@/interfaces/podcast";

// In-memory cache: feed_url -> { episodes, fetchedAt }
const episodeCache = new Map<
  string,
  { episodes: RssEpisode[]; fetchedAt: number }
>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  // `?processed=1` returns only processed episodes (transcript ready + takeaways).
  processed: z.coerce.number().int().min(0).max(1).optional(),
});

// Internal cap on the processed-episode candidate scan before filtering to
// those with takeaways rows. Kept small — the client requests a handful (6).
const PROCESSED_SCAN_LIMIT = 50;

/**
 * One batch query mapping episode ids → whether they have an AI breakdown
 * (takeaways rows). Resilient: on any query error, returns an all-false set so
 * the caller degrades to has_breakdown:false everywhere rather than failing.
 */
async function fetchBreakdownIds(
  supabase: ReturnType<typeof createBackendSupabaseClient>,
  episodeIds: string[]
): Promise<Set<string>> {
  const ids = Array.from(new Set(episodeIds.filter(Boolean)));
  if (ids.length === 0) return new Set();
  const { data, error } = await supabase
    .from("episode_takeaways")
    .select("episode_id")
    .in("episode_id", ids);
  if (error || !data) return new Set();
  return new Set(data.map((r) => r.episode_id as string));
}

async function fetchAndParseEpisodes(feedUrl: string): Promise<RssEpisode[]> {
  // Check cache
  const cached = episodeCache.get(feedUrl);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.episodes;
  }

  // Clean stale entries
  episodeCache.forEach((val, key) => {
    if (Date.now() - val.fetchedAt > CACHE_TTL_MS) {
      episodeCache.delete(key);
    }
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  const response = await fetch(feedUrl, {
    headers: {
      "User-Agent": "dLogos-RSS-Parser/1.0",
      Accept:
        "application/rss+xml, application/xml, text/xml, application/atom+xml",
    },
    signal: controller.signal,
  });
  clearTimeout(timeoutId);

  if (!response.ok) {
    throw new Error(
      `Failed to fetch RSS feed: ${response.status} ${response.statusText}`
    );
  }

  const rssContent = await response.text();
  const episodes = parseRssFeed(rssContent);

  // Cache the result
  episodeCache.set(feedUrl, { episodes, fetchedAt: Date.now() });

  return episodes;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const validation = QuerySchema.safeParse(req.query);
  if (!validation.success) {
    return res
      .status(400)
      .json(
        errorResponse(
          validation.error.issues.map((i) => i.message).join(", ")
        )
      );
  }

  const { id: podcastId, page, limit, processed } = validation.data;

  try {
    const supabase = createBackendSupabaseClient(req);

    const { data: podcast, error: podcastError } = await supabase
      .from("podcasts")
      .select("feed_url, last_episodes_synced_at, episode_auto_process")
      .eq("id", podcastId)
      .single();

    if (podcastError || !podcast) {
      return res.status(404).json(errorResponse("Podcast not found"));
    }

    // `?processed=1`: return only processed episodes (transcript ready + AI
    // breakdown). Scan the newest transcript-ready episodes, keep those with
    // takeaways rows, return the first `limit`. Same response shape as the
    // table-synced path; every returned episode has has_breakdown:true.
    if (processed === 1) {
      const { data: readyEpisodes, error: readyError } = await supabase
        .from("episodes")
        .select(
          "id, guid, title, description, date_published, duration_seconds, audio_url, episode_url, image_url, slug, categories, tags, youtube_url"
        )
        .eq("podcast_id", podcastId)
        .eq("transcript_status", "ready")
        .order("date_published", { ascending: false, nullsFirst: false })
        .limit(PROCESSED_SCAN_LIMIT);

      const candidates = readyError ? [] : readyEpisodes ?? [];
      const breakdownIds = await fetchBreakdownIds(
        supabase,
        candidates.map((e) => e.id)
      );
      const withBreakdown = candidates
        .filter((e) => breakdownIds.has(e.id))
        .slice(0, limit);

      res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=60");
      return res.status(200).json(
        successResponse({
          episodes: withBreakdown.map((e) => ({
            guid: e.guid,
            title: e.title,
            description: e.description ?? undefined,
            date_published: e.date_published ?? undefined,
            duration: e.duration_seconds ?? undefined,
            audio_url: e.audio_url ?? undefined,
            episode_url: e.episode_url ?? undefined,
            image_url: e.image_url ?? undefined,
            youtube_url: e.youtube_url ?? null,
            slug: e.slug,
            categories: e.categories ?? [],
            tags: e.tags ?? [],
            id: e.id,
            has_breakdown: true,
          })),
          pagination: {
            page: 1,
            limit,
            total_count: withBreakdown.length,
            total_pages: 1,
            has_more: false,
          },
        })
      );
    }

    // Served again for /admin only (legacy/to-port/README.md): the catalog sync this used to
    // start is gone from `services/episodes` (the podcast and episode pages refresh it in
    // process), so this route only reads.
    const triggerSyncIfNeeded = (_dbEpisodeCount: number) => {};

    // Table-first: if this podcast's episodes have been synced, serve from the DB.
    const { data: dbEpisodes, count, error: dbError } = await supabase
      .from("episodes")
      .select(
        "id, guid, title, description, date_published, duration_seconds, audio_url, episode_url, image_url, slug, categories, tags, youtube_url",
        { count: "exact" }
      )
      .eq("podcast_id", podcastId)
      .order("date_published", { ascending: false, nullsFirst: false })
      .range((page - 1) * limit, page * limit - 1);

    // PGRST103 = "Requested range not satisfiable" (page beyond data).
    // If we hit that error but the table has rows, do a head-count and return
    // an empty page rather than falling through to the live-parse path.
    if (dbError && dbError.code === "PGRST103") {
      const { count: headCount } = await supabase
        .from("episodes")
        .select("*", { count: "exact", head: true })
        .eq("podcast_id", podcastId);

      if ((headCount ?? 0) > 0) {
        triggerSyncIfNeeded(headCount ?? 0);
        const total_count = headCount ?? 0;
        const total_pages = Math.ceil(total_count / limit);
        res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=60");
        return res.status(200).json(
          successResponse({
            episodes: [],
            pagination: { page, limit, total_count, total_pages, has_more: false },
          })
        );
      }
      // headCount === 0 — table has no rows for this podcast; fall through.
    } else if (!dbError && (count ?? 0) > 0) {
      triggerSyncIfNeeded(count ?? 0);
      const total_count = count ?? 0;
      const total_pages = Math.ceil(total_count / limit);
      // One batch query flags which of this page's episodes have an AI
      // breakdown. Degrades to all-false on error — never fails the response.
      const breakdownIds = await fetchBreakdownIds(
        supabase,
        (dbEpisodes ?? []).map((e) => e.id)
      );
      res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=60");
      return res.status(200).json(
        successResponse({
          episodes: (dbEpisodes ?? []).map((e) => ({
            guid: e.guid,
            title: e.title,
            description: e.description ?? undefined,
            date_published: e.date_published ?? undefined,
            duration: e.duration_seconds ?? undefined,
            audio_url: e.audio_url ?? undefined,
            episode_url: e.episode_url ?? undefined,
            image_url: e.image_url ?? undefined,
            youtube_url: e.youtube_url ?? null,
            slug: e.slug, // additive — existing consumers ignore it; new UIs link to episode pages
            // Seeded per-episode taxonomy (see the episode_categories section). Always an
            // array so a card can render it without a null guard.
            categories: e.categories ?? [],
            tags: e.tags ?? [],
            id: e.id, // additive — enables card-level saves; the live RSS-parse path omits it
            has_breakdown: breakdownIds.has(e.id),
          })),
          pagination: { page, limit, total_count, total_pages, has_more: page < total_pages },
        })
      );
    }
    // fall through to the existing live RSS parse for unsynced podcasts
    triggerSyncIfNeeded(0);

    if (!podcast.feed_url) {
      return res.status(200).json(
        successResponse({
          episodes: [],
          pagination: {
            page,
            limit,
            total_count: 0,
            total_pages: 0,
            has_more: false,
          },
        })
      );
    }

    const allEpisodes = await fetchAndParseEpisodes(podcast.feed_url);

    const total_count = allEpisodes.length;
    const total_pages = Math.ceil(total_count / limit);
    const start = (page - 1) * limit;
    const episodes = allEpisodes.slice(start, start + limit);

    // Cache response for 10 minutes at the HTTP level too
    res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=60");

    return res.status(200).json(
      successResponse({
        episodes,
        pagination: {
          page,
          limit,
          total_count,
          total_pages,
          has_more: page < total_pages,
        },
      })
    );
  } catch (error) {
    console.error("Error fetching RSS episodes:", error);

    if (error instanceof Error && error.name === "AbortError") {
      return res
        .status(408)
        .json(errorResponse("RSS feed request timed out"));
    }

    return res
      .status(500)
      .json(errorResponse("Failed to fetch episodes from RSS feed"));
  }
}
