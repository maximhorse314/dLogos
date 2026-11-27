// FROZEN ORACLE (2026-10-21): a show's episode list pages as read before `rssEpisodesColumns` (services/episodes/catalog.ts
// listRssEpisodes at c5fd003dc, its synced-rows path; the live-feed path is the runner's, unchanged). See episodeCatalog.pglite.ts.
import { and, asc, count, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { episodeTakeaways, episodes, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import type { RssEpisode } from "@/interfaces/podcast";
import type { RssEpisodePage } from "@/services/episodes";

const LIST_COLUMNS = {
  id: episodes.id,
  guid: episodes.guid,
  title: episodes.title,
  description: episodes.description,
  date_published: episodes.datePublished,
  duration_seconds: episodes.durationSeconds,
  audio_url: episodes.audioUrl,
  episode_url: episodes.episodeUrl,
  image_url: episodes.imageUrl,
  slug: episodes.slug,
  categories: episodes.categories,
  tags: episodes.tags,
  youtube_url: episodes.youtubeUrl,
};
interface ListRow {
  id: string;
  guid: string;
  title: string;
  slug: string;
  description: string | null;
  date_published: string | null;
  duration_seconds: number | null;
  audio_url: string | null;
  episode_url: string | null;
  image_url: string | null;
  categories: string[] | null;
  tags: string[] | null;
  youtube_url: string | null;
}
function toRssEpisode(e: ListRow, hasBreakdown: boolean): RssEpisode {
  return {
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
    has_breakdown: hasBreakdown,
  };
}
async function withBreakdown(db: Db, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db.selectDistinct({ id: episodeTakeaways.episodeId }).from(episodeTakeaways).where(inArray(episodeTakeaways.episodeId, ids));
  return new Set(rows.map((r) => r.id));
}
export async function listRssEpisodes(db: Db, { podcastId, page, limit }: { podcastId: string; page: number; limit: number }): Promise<RssEpisodePage> {
  const [[podcast], [counted]] = await Promise.all([
    db.select({ feedUrl: podcasts.feedUrl }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1),
    db.select({ total: count(), dated: count(episodes.datePublished) }).from(episodes).where(eq(episodes.podcastId, podcastId)),
  ]);
  if (!podcast) throw new Error("podcast_not_found");
  const offset = (page - 1) * limit;
  const paged = (total: number, rows: RssEpisode[]): RssEpisodePage => {
    const totalPages = Math.ceil(total / limit);
    return { episodes: rows, pagination: { page, limit, total_count: total, total_pages: totalPages, has_more: page < totalPages } };
  };

  const total = Number(counted?.total ?? 0);
  if (total > 0) {
    const datedCount = Number(counted?.dated ?? 0);
    const dated =
      offset < datedCount
        ? await db
            .select(LIST_COLUMNS)
            .from(episodes)
            .where(and(eq(episodes.podcastId, podcastId), isNotNull(episodes.datePublished)))
            .orderBy(desc(episodes.datePublished), asc(episodes.id))
            .limit(limit)
            .offset(offset)
        : [];
    const undated =
      dated.length < limit && offset + limit > datedCount
        ? await db
            .select(LIST_COLUMNS)
            .from(episodes)
            .where(and(eq(episodes.podcastId, podcastId), isNull(episodes.datePublished)))
            .orderBy(asc(episodes.id))
            .limit(limit - dated.length)
            .offset(Math.max(0, offset - datedCount))
        : [];
    const rows: ListRow[] = [...dated, ...undated];
    const flagged = await withBreakdown(db, rows.map((r) => r.id));
    return paged(total, rows.map((r) => toRssEpisode(r, flagged.has(r.id))));
  }
  if (!podcast.feedUrl) return paged(0, []);
  const all: RssEpisode[] = [];
  return paged(all.length, all.slice(offset, offset + limit));
}
