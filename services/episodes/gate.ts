import { and, eq } from "drizzle-orm";
import { episodes, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import { EPISODE_FIELDS, toEpisode } from "./rows";
import type { EpisodeGate, EpisodeSlugPair } from "./types";

/**
 * The show behind a slug and its episode behind the episode slug, in one round trip (the show,
 * left-joined to its episode on `(podcast_id, slug)`). `null` is an unknown show; a known
 * show without that episode has `episode: null`. Only rendered columns are selected; the role
 * bypasses RLS, so the projection is the guard.
 */
export async function getEpisodeGate(db: Db, { podcastSlug, episodeSlug }: EpisodeSlugPair): Promise<EpisodeGate | null> {
  const [row] = await db
    .select({
      podcast: {
        id: podcasts.id,
        slug: podcasts.slug,
        name: podcasts.name,
        image_url: podcasts.imageUrl,
        feed_url: podcasts.feedUrl,
        last_episodes_synced_at: podcasts.lastEpisodesSyncedAt,
        episode_auto_process: podcasts.episodeAutoProcess,
      },
      episode: EPISODE_FIELDS,
    })
    .from(podcasts)
    .leftJoin(episodes, and(eq(episodes.podcastId, podcasts.id), eq(episodes.slug, episodeSlug)))
    .where(eq(podcasts.slug, podcastSlug))
    .limit(1);
  if (!row) return null;
  return { podcast: row.podcast, episode: row.episode?.id ? toEpisode(row.episode) : null };
}
