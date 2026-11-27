import { and, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { episodes, podcastTracking, podcasts } from "@/db/schema";

/**
 * EPISODE VIDEOS: the data the video sweep reads and writes (the `sync-watched` route syncs the
 * watched shows' catalogs; ops-runner's `episode-video-resolve` job matches videos over YouTube and
 * Podchaser): the watched shows, the episodes still waiting for a video, the show's cached channel
 * id, and each episode's answer.
 */

export interface VideoWatchShow {
  id: string;
  name: string | null;
  feed_url: string;
  /** Read by the catalog sync the sweep runs (`syncPodcastCatalogs`). */
  episode_auto_process: boolean;
  youtube_channel_url: string | null;
  youtube_channel_id: string | null;
}

/**
 * THE WATCH SET: the shows tracked with `podcast_tracking.resolve_video` that have a feed, the
 * catalog synced longest ago first (never synced first); the `limit` stalest when given. The tracked
 * set is a few hundred rows, so the join needs no index of its own.
 */
export async function listVideoWatchShows(db: Db, { limit }: { limit?: number } = {}): Promise<VideoWatchShow[]> {
  const query = db
    .select({
      id: podcasts.id,
      name: podcasts.name,
      feed_url: podcasts.feedUrl,
      episode_auto_process: podcasts.episodeAutoProcess,
      youtube_channel_url: podcasts.youtubeChannelUrl,
      youtube_channel_id: podcasts.youtubeChannelId,
    })
    .from(podcasts)
    .innerJoin(podcastTracking, and(eq(podcastTracking.podcastId, podcasts.id), eq(podcastTracking.resolveVideo, true)))
    .where(isNotNull(podcasts.feedUrl))
    .orderBy(sql`${podcasts.lastEpisodesSyncedAt} asc nulls first`, podcasts.id);
  const rows = limit === undefined ? await query : await query.limit(limit);
  return rows.map((r) => ({ ...r, feed_url: r.feed_url as string }));
}

export interface EpisodeAwaitingVideo {
  id: string;
  podcast_id: string;
  guid: string;
  duration_seconds: number | null;
  date_published: string | null;
}

/**
 * The shows' episodes with no video yet, published inside [`publishedSince`, `publishedUntil`],
 * newest first, at most `limit`: never checked, or a checked miss whose last look was before
 * `recheckBefore` while it was published after `recheckFloor`. No join with `podcasts` (it timed out
 * at staging scale); the caller passes the show ids in chunks.
 */
export async function listEpisodesAwaitingVideo(
  db: Db,
  input: { podcastIds: string[]; publishedSince: string; publishedUntil: string; recheckBefore: string; recheckFloor: string; limit: number },
): Promise<EpisodeAwaitingVideo[]> {
  if (input.podcastIds.length === 0) return [];
  const rows = await db
    .select({ id: episodes.id, podcast_id: episodes.podcastId, guid: episodes.guid, duration_seconds: episodes.durationSeconds, date_published: episodes.datePublished })
    .from(episodes)
    .where(
      and(
        inArray(episodes.podcastId, input.podcastIds),
        isNull(episodes.youtubeUrl),
        gte(episodes.datePublished, input.publishedSince),
        lte(episodes.datePublished, input.publishedUntil),
        or(isNull(episodes.youtubeCheckedAt), and(lt(episodes.youtubeCheckedAt, input.recheckBefore), gte(episodes.datePublished, input.recheckFloor))),
      ),
    )
    .orderBy(sql`${episodes.datePublished} desc nulls last`)
    .limit(input.limit);
  return rows.map((r) => ({ ...r, podcast_id: r.podcast_id as string, guid: r.guid as string, date_published: r.date_published ? new Date(r.date_published).toISOString() : null }));
}

/** The show's YouTube channel id, resolved once from its channel URL and kept. */
export async function saveYoutubeChannelId(db: Db, { podcastId, channelId }: { podcastId: string; channelId: string }): Promise<void> {
  await db.update(podcasts).set({ youtubeChannelId: channelId }).where(eq(podcasts.id, podcastId));
}

/**
 * The sweep's answer for one episode: its video (and how it was found), or a checked miss. Either
 * way the check is stamped, so a miss is not re-queried until the recheck window allows it.
 */
export async function recordEpisodeVideo(
  db: Db,
  { episodeId, video }: { episodeId: string; video: { id: string; source: "rss" | "podchaser" } | null },
): Promise<void> {
  const checked = { youtubeCheckedAt: new Date().toISOString() };
  await db
    .update(episodes)
    .set(video ? { ...checked, youtubeUrl: `https://www.youtube.com/watch?v=${video.id}`, youtubeVideoId: video.id, youtubeSource: video.source } : checked)
    .where(eq(episodes.id, episodeId));
}
