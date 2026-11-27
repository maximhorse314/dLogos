import { asc, desc, eq } from "drizzle-orm";
import { episodes, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";

/** One episode page in the sitemap. */
export interface SitemapEpisode {
  podcastSlug: string;
  episodeSlug: string;
  updatedAt: string;
}

/**
 * The 1,000 newest episodes for `sitemap-episodes.xml`. Deliberately not the whole catalog: which
 * pages Google should index is an open SEO decision (docs/tech-debt.md), and past 50,000 URLs one
 * file is not enough. Ties on the publish time break on the id, so the cutoff is stable.
 */
export async function listSitemapEpisodes(db: Db): Promise<SitemapEpisode[]> {
  const rows = await db
    .select({ podcastSlug: podcasts.slug, episodeSlug: episodes.slug, updatedAt: episodes.updatedAt })
    .from(episodes)
    .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .orderBy(desc(episodes.datePublished), asc(episodes.id))
    .limit(1000);
  return rows.filter((r) => r.podcastSlug && r.episodeSlug);
}
