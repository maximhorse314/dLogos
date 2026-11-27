import { and, asc, eq, exists, inArray, sql } from "drizzle-orm";
import { episodeChapters, episodeClaims, episodeTakeaways, episodes } from "@/db/schema";
import type { Db } from "@/db/client";
import { alias } from "drizzle-orm/pg-core";
import { jsonFields, type IdRef } from "@/db/bundle";
import type { Episode } from "@/interfaces/episode";
import { MAX_FEATURED_EPISODES_PER_PODCAST } from "@/constants/featuredEpisodes";
import type { FeaturedClaim } from "@/schemas/featuredEpisode";
import { EPISODE_FIELDS, toEpisode } from "./rows";
import type { FeaturedEpisodesForEdit } from "./types";

/**
 * THE PODCAST PAGE'S FEATURED EPISODE: the admin's picks (`episodes.is_featured_on_pod`, capped at
 * MAX_FEATURED_EPISODES_PER_PODCAST), newest first, else the show's newest episode.
 */

const NEWEST = sql`${episodes.datePublished} desc nulls last`;

async function selectFeatured(db: Db, podcastId: string): Promise<Episode[]> {
  const rows = await db
    .select(EPISODE_FIELDS)
    .from(episodes)
    .where(and(eq(episodes.podcastId, podcastId), eq(episodes.isFeaturedOnPod, true)))
    .orderBy(NEWEST)
    .limit(MAX_FEATURED_EPISODES_PER_PODCAST);
  return rows.map(toEpisode);
}

/**
 * THE FEATURED EPISODES (builder): the admin's picks (at most MAX_FEATURED_EPISODES_PER_PODCAST),
 * newest first, else the show's newest episode, as `toEpisode` rows (`is_featured_on_pod` tells a pick
 * from the fallback). The show may be an `IdRef` (a page's slug lookup). Rows map with `toEpisode`,
 * awaited or inside a bundle (`FEATURED_ORDER`).
 */
export function featuredEpisodesQuery(db: Db, podcastId: IdRef) {
  const pick = alias(episodes, "pick");
  const picked = exists(db.select({ one: sql`1` }).from(pick).where(and(eq(pick.podcastId, podcastId), eq(pick.isFeaturedOnPod, true))));
  const newest = db.select({ id: pick.id }).from(pick).where(eq(pick.podcastId, podcastId)).orderBy(sql`${pick.datePublished} desc nulls last`).limit(1);
  return db
    .select({ ...jsonFields(EPISODE_FIELDS), newest: sql<number>`row_number() over (order by ${NEWEST})`.as("featured_order") })
    .from(episodes)
    .where(and(eq(episodes.podcastId, podcastId), sql`case when ${picked} then ${episodes.isFeaturedOnPod} else ${episodes.id} = (${newest}) end`))
    .orderBy(NEWEST)
    .limit(MAX_FEATURED_EPISODES_PER_PODCAST);
}

/** `featuredEpisodesQuery`'s order inside its JSON array. */
export const FEATURED_ORDER = sql`s."featured_order"`;

/** The featured episodes as the hero renders them (`featuredEpisodesQuery`): one statement. */
export async function listFeaturedEpisodes(db: Db, { podcastId }: { podcastId: string }): Promise<Episode[]> {
  return (await featuredEpisodesQuery(db, podcastId)).map((row) => toEpisode(row as unknown as Parameters<typeof toEpisode>[0]));
}

/** The Admin Hub Manage flow's read: each featured episode with its whole breakdown, in edit shape. */
export async function getFeaturedEpisodesForEdit(db: Db, { podcastId }: { podcastId: string }): Promise<FeaturedEpisodesForEdit> {
  const picks = await selectFeatured(db, podcastId);
  const ids = picks.map((e) => e.id);
  if (ids.length === 0) return { episodes: [] };
  const [takeaways, chapters, claims] = await Promise.all([
    db
      .select({ episodeId: episodeTakeaways.episodeId, text: episodeTakeaways.text, tags: episodeTakeaways.tags, start_ms: episodeTakeaways.startMs })
      .from(episodeTakeaways)
      .where(inArray(episodeTakeaways.episodeId, ids))
      .orderBy(asc(episodeTakeaways.position)),
    db
      .select({ episodeId: episodeChapters.episodeId, title: episodeChapters.title, start_ms: episodeChapters.startMs })
      .from(episodeChapters)
      .where(inArray(episodeChapters.episodeId, ids))
      .orderBy(asc(episodeChapters.position)),
    db
      .select({
        episodeId: episodeClaims.episodeId,
        claim: episodeClaims.claim,
        verdict: episodeClaims.verdict,
        explanation: episodeClaims.explanation,
        source_name: episodeClaims.sourceName,
        source_url: episodeClaims.sourceUrl,
        start_ms: episodeClaims.startMs,
        model: episodeClaims.model,
      })
      .from(episodeClaims)
      .where(inArray(episodeClaims.episodeId, ids))
      .orderBy(asc(episodeClaims.position)),
  ]);
  return {
    episodes: picks.map((e) => {
      const t = takeaways.filter((r) => r.episodeId === e.id);
      const c = chapters.filter((r) => r.episodeId === e.id);
      return {
        id: e.id,
        title: e.title,
        slug: e.slug,
        date_published: e.date_published,
        transcript_status: e.transcript_status,
        has_breakdown: t.length > 0 || c.length > 0,
        ai_summary: e.ai_summary ?? "",
        takeaways: t.map((r) => ({ text: r.text, tags: r.tags ?? [], start_ms: r.start_ms ?? null })),
        chapters: c.map((r) => ({ title: r.title, start_ms: r.start_ms })),
        claims: claims
          .filter((r) => r.episodeId === e.id)
          .map((r) => ({
            claim: r.claim,
            verdict: r.verdict as FeaturedClaim["verdict"],
            explanation: r.explanation,
            source_name: r.source_name ?? null,
            source_url: r.source_url ?? null,
            start_ms: r.start_ms ?? null,
            model: r.model || "admin",
          })),
      };
    }),
  };
}
