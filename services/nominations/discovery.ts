import { and, asc, count, desc, eq, min, sql } from "drizzle-orm";
import { nominationSignatures as ns, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonObject, jsonRows, rowColumns, rowOf, runBundle } from "@/db/bundle";
import { notHidden } from "@/services/discovery/rows";
import { nominationKeys, type NominationRef } from "./pairKeys";
import type { JsonRow, NominationKeys, NominationPageDiscoveryBundle } from "./types";

/**
 * THE DISCOVERY BUNDLE (content tier), ONE statement: the page's footer (`get_nomination_page_discovery`,
 * ported): the most-signed other nominees on this show and the other shows this nominee is wanted on,
 * each with its signature count, in the RPC's JSON shape, ties broken by id. Hidden nominations are
 * left out (`notHidden`: their pages are 404s). Named by the page's slugs (or ids), resolved in the
 * statement (`nominationKeys`), so it starts beside the core read. Null when either slug is unknown.
 */
export async function getNominationPageDiscovery(
  db: Db,
  query: { pair: NominationRef; limits?: DiscoveryLimits },
): Promise<NominationPageDiscoveryBundle | null> {
  const bundle = discoveryColumns(db, nominationKeys(query.pair), query.limits);
  return toDiscoveryBundle(await runBundle(db, bundle.columns), bundle.limits);
}

export interface DiscoveryLimits {
  other_nominees?: number;
  cross_podcast?: number;
}

/**
 * The discovery bundle's columns (`found`, `others`, `shows`), for a statement of its own
 * (`getNominationPageDiscovery`) or a larger one (`getNominationPageContent`); map with `toDiscoveryBundle`.
 */
export function discoveryColumns(db: Db, { podcastId, nomineeProfileId }: NominationKeys, requested: DiscoveryLimits | undefined) {
  const limits = {
    other_nominees: requested?.other_nominees ?? 10,
    cross_podcast: requested?.cross_podcast ?? 100,
  };

  const others = db
    .select({ nomineeId: ns.nomineeProfileId, votes: count().as("votes_count"), first: min(ns.createdAt).as("first_vote_at") })
    .from(ns)
    .where(and(eq(ns.podcastId, podcastId), sql`${ns.nomineeProfileId} is distinct from ${nomineeProfileId}`, notHidden(ns.podcastId, ns.nomineeProfileId)))
    .groupBy(ns.nomineeProfileId)
    .orderBy(desc(count()), asc(ns.nomineeProfileId))
    .limit(limits.other_nominees)
    .as("c");
  const shows = db
    .select({ podcastId: ns.podcastId, votes: count().as("votes_count"), first: min(ns.createdAt).as("first_vote_at") })
    .from(ns)
    .where(and(eq(ns.nomineeProfileId, nomineeProfileId), notHidden(ns.podcastId, ns.nomineeProfileId)))
    .groupBy(ns.podcastId)
    .orderBy(desc(count()), asc(ns.podcastId))
    .limit(limits.cross_podcast)
    .as("s");

  const nominee = jsonObject({
    id: profiles.id,
    slug: profiles.slug,
    first_name: profiles.firstName,
    last_name: profiles.lastName,
    x_handle: profiles.xHandle,
    bio: profiles.bio,
    image_url: profiles.imageUrl,
  });
  const otherRow = jsonObject({
    podcast_id: sql`${podcastId}::uuid`,
    x_handle: profiles.xHandle,
    voter_id: sql`null`,
    votes_count: others.votes,
    first_vote_at: sql`${others.first}::text`,
    podcast: sql`null`,
    nominee,
    voter: sql`null`,
    votes: sql`null`,
  });
  const podcast = jsonObject({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, image_url: podcasts.imageUrl, description: podcasts.description });
  const showRow = jsonObject({
    podcast_id: podcasts.id,
    x_handle: sql`null`,
    voter_id: sql`null`,
    votes_count: shows.votes,
    first_vote_at: sql`${shows.first}::text`,
    podcast,
    nominee: sql`null`,
    voter: sql`null`,
    votes: sql`null`,
  });

  const otherOrder = [desc(others.votes), asc(others.nomineeId)];
  const showOrder = [desc(shows.votes), asc(shows.podcastId)];
  const columns = {
    // Both ids resolved (slugs the page names may be unknown): else there is no footer.
    found: sql<boolean>`(${podcastId}::uuid is not null and ${nomineeProfileId}::uuid is not null)`,
    others: jsonRows<{ row: JsonRow }>(db.select(rowColumns(otherRow, otherOrder)).from(others).innerJoin(profiles, eq(profiles.id, others.nomineeId)), sql`s.n`),
    shows: jsonRows<{ row: JsonRow }>(db.select(rowColumns(showRow, showOrder)).from(shows).innerJoin(podcasts, eq(podcasts.id, shows.podcastId)), sql`s.n`),
  };
  return { columns, limits };
}

/** A row holding `discoveryColumns` as the footer reads it; null when either slug is unknown. */
export function toDiscoveryBundle(row: Record<string, unknown>, limits: ReturnType<typeof discoveryColumns>["limits"]): NominationPageDiscoveryBundle | null {
  if (!row.found) return null;
  return { other_nominees: (row.others as { row: JsonRow }[]).map(rowOf<JsonRow>), cross_podcast_votes: (row.shows as { row: JsonRow }[]).map(rowOf<JsonRow>), limits };
}
