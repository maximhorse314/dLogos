// FROZEN ORACLE (2026-10-20): the pre-builder implementation, kept only so the parity test
// (nominationBundles.pglite.ts) proves the builders return the same bytes. Never import it from app code.
import { and, count, desc, eq, min, sql } from "drizzle-orm";
import { nominationSignatures as ns, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { notHidden } from "@/services/discovery/rows";
import { resolvePageIds } from "@/services/nominations/pageShared";
import type { NominationPageDiscoveryBundle, NominationPair } from "@/services/nominations/types";

/**
 * The page's footer (`get_nomination_page_discovery`, ported): the most-signed other nominees on
 * this show and the other shows this nominee is wanted on, each with its signature count, in the
 * RPC's JSON shape. The two lists run in parallel and leave hidden nominations out (`notHidden`: their
 * pages are 404s). Null when either slug is unknown.
 */
export async function getNominationPageDiscovery(
  db: Db,
  query: NominationPair & { limits?: { other_nominees?: number; cross_podcast?: number } },
): Promise<NominationPageDiscoveryBundle | null> {
  const ids = await resolvePageIds(db, query);
  if (!ids) return null;
  const limits = {
    other_nominees: query.limits?.other_nominees ?? 10,
    cross_podcast: query.limits?.cross_podcast ?? 100,
  };

  const others = db
    .select({ nomineeId: ns.nomineeProfileId, votes: count().as("votes_count"), first: min(ns.createdAt).as("first_vote_at") })
    .from(ns)
    .where(and(eq(ns.podcastId, ids.podcastId), sql`${ns.nomineeProfileId} is distinct from ${ids.nomineeId}`, notHidden(ns.podcastId, ns.nomineeProfileId)))
    .groupBy(ns.nomineeProfileId)
    .orderBy(desc(count()))
    .limit(limits.other_nominees)
    .as("c");
  const shows = db
    .select({ podcastId: ns.podcastId, votes: count().as("votes_count"), first: min(ns.createdAt).as("first_vote_at") })
    .from(ns)
    .where(and(eq(ns.nomineeProfileId, ids.nomineeId), notHidden(ns.podcastId, ns.nomineeProfileId)))
    .groupBy(ns.podcastId)
    .orderBy(desc(count()))
    .limit(limits.cross_podcast)
    .as("c");

  const [otherRows, showRows] = await Promise.all([
    db
      .select({
        votes: others.votes,
        first: others.first,
        id: profiles.id,
        slug: profiles.slug,
        first_name: profiles.firstName,
        last_name: profiles.lastName,
        x_handle: profiles.xHandle,
        bio: profiles.bio,
        image_url: profiles.imageUrl,
      })
      .from(others)
      .innerJoin(profiles, eq(profiles.id, others.nomineeId))
      .orderBy(desc(others.votes)),
    db
      .select({
        votes: shows.votes,
        first: shows.first,
        id: podcasts.id,
        name: podcasts.name,
        slug: podcasts.slug,
        image_url: podcasts.imageUrl,
        description: podcasts.description,
      })
      .from(shows)
      .innerJoin(podcasts, eq(podcasts.id, shows.podcastId))
      .orderBy(desc(shows.votes)),
  ]);

  return {
    other_nominees: otherRows.map(({ votes, first, ...nominee }) => ({
      podcast_id: ids.podcastId,
      x_handle: nominee.x_handle,
      voter_id: null,
      votes_count: Number(votes),
      first_vote_at: first,
      podcast: null,
      nominee,
      voter: null,
      votes: null,
    })),
    cross_podcast_votes: showRows.map(({ votes, first, ...podcast }) => ({
      podcast_id: podcast.id,
      x_handle: null,
      voter_id: null,
      votes_count: Number(votes),
      first_vote_at: first,
      podcast,
      nominee: null,
      voter: null,
      votes: null,
    })),
    limits,
  };
}
