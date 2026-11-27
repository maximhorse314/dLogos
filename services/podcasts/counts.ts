import { and, count, countDistinct, eq, inArray, sql, type SQL } from "drizzle-orm";
import { nominationSignatures, podcasts, topics } from "@/db/schema";
import { notHidden } from "@/services/nominations/hidden";
import type { Db } from "@/db/client";
import { jsonFields, runBundle, type IdRef } from "@/db/bundle";
import type { PodcastCard, PodcastCounts, PodcastSubject } from "./types";

/**
 * Several shows' live numbers in one grouped statement: distinct nominees and every signature
 * (private ones counted, never named), hidden pairs left out. A show with no signatures is absent.
 */
export async function listPodcastCounts(db: Db, { podcastIds }: { podcastIds: string[] }): Promise<Record<string, Omit<PodcastCounts, "topics">>> {
  if (podcastIds.length === 0) return {};
  const rows = await db
    .select({ podcastId: nominationSignatures.podcastId, nominees: countDistinct(nominationSignatures.nomineeProfileId), votes: count() })
    .from(nominationSignatures)
    .where(and(inArray(nominationSignatures.podcastId, podcastIds), notHidden(nominationSignatures.podcastId, nominationSignatures.nomineeProfileId)))
    .groupBy(nominationSignatures.podcastId);
  return Object.fromEntries(rows.map((r) => [r.podcastId, { nominees: Number(r.nominees), votes: Number(r.votes) }]));
}

/**
 * THE LIVE NUMBERS OF ONE SHOW (builder): distinct nominees, every signature (public and private: a
 * private backer is counted, never named) and its topics, as three scalar columns (`nominees`,
 * `votes`, `topics`), each on a `podcast_id` index. A hidden pair (`page_config.hidden`) is in neither
 * count. Read per request, never cached. Map with `toPodcastCounts`.
 */
export function podcastCountsColumns(podcastId: IdRef) {
  const signed = and(eq(nominationSignatures.podcastId, podcastId), notHidden(nominationSignatures.podcastId, nominationSignatures.nomineeProfileId));
  return {
    nominees: sql<number>`(select count(distinct ${nominationSignatures.nomineeProfileId}) from ${nominationSignatures} where ${signed})`,
    votes: sql<number>`(select count(*) from ${nominationSignatures} where ${signed})`,
    topics: sql<number>`(select count(*) from ${topics} where ${eq(topics.podcastId, podcastId)})`,
  };
}

export function toPodcastCounts(raw: { nominees: unknown; votes: unknown; topics: unknown } | null | undefined): PodcastCounts {
  return { nominees: Number(raw?.nominees ?? 0), votes: Number(raw?.votes ?? 0), topics: Number(raw?.topics ?? 0) };
}

/** The live numbers of one show (`podcastCountsColumns`): one statement. */
export async function getPodcastCounts(db: Db, { podcastId }: PodcastSubject): Promise<PodcastCounts> {
  return toPodcastCounts(await runBundle(db, podcastCountsColumns(podcastId)));
}

/**
 * "YOU MIGHT ALSO LIKE" CARDS (builder): several shows by slug (a list, or a subquery of slugs the
 * statement reads: a page's own picks), the artwork and host the card shows (an admin's pick often
 * stores only name, slug and description) with distinct nominees and every signature (private ones
 * counted, never named), the hero's two numbers. A slug with no show is absent; a show with no
 * signatures is 0. A hidden pair is in no count. Map with `toPodcastCards`.
 */
export function podcastCardsQuery(db: Db, slugs: readonly string[] | SQL) {
  return db
    .select(
      jsonFields({
        slug: podcasts.slug,
        imageUrl: podcasts.imageUrl,
        host: podcasts.host,
        nominees: countDistinct(nominationSignatures.nomineeProfileId),
        votes: count(nominationSignatures.id),
      }),
    )
    .from(podcasts)
    .leftJoin(
      nominationSignatures,
      and(eq(nominationSignatures.podcastId, podcasts.id), notHidden(nominationSignatures.podcastId, nominationSignatures.nomineeProfileId)),
    )
    .where(Array.isArray(slugs) ? inArray(podcasts.slug, slugs as string[]) : sql`${podcasts.slug} in (${slugs})`)
    .groupBy(podcasts.id);
}

export function toPodcastCards(rows: Record<"slug" | "imageUrl" | "host" | "nominees" | "votes", unknown>[]): Record<string, PodcastCard> {
  return Object.fromEntries(
    rows.map((r) => [r.slug as string, { imageUrl: (r.imageUrl as string | null) ?? null, host: (r.host as string | null) ?? null, nominees: Number(r.nominees), votes: Number(r.votes) }]),
  );
}

/** Several shows' cards by slug (`podcastCardsQuery`): one statement. */
export async function listPodcastCardsBySlug(db: Db, { slugs }: { slugs: string[] }): Promise<Record<string, PodcastCard>> {
  if (slugs.length === 0) return {};
  return toPodcastCards(await podcastCardsQuery(db, slugs));
}
