// FROZEN ORACLE (2026-10-20, base 27a535fe0): the pre-refactor implementation, kept only so the parity test
// (nominationLiveParity.pglite.ts) proves the refactored reads return the same bytes. Never import it from app code.
import { desc, inArray } from "drizzle-orm";
import { nominationSignatures as ns, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { RecentlyVotedNomination, RecentVotePerson } from "@/services/nominations/types";

const MAX_WINDOW = 5000;
const MAX_LIMIT = 50;

const PERSON_COLUMNS = {
  id: profiles.id,
  firstName: profiles.firstName,
  lastName: profiles.lastName,
  xHandle: profiles.xHandle,
  username: profiles.username,
  slug: profiles.slug,
  imageUrl: profiles.imageUrl,
};

/**
 * "Trending nominees" (the nomination page's carousel, site-wide): the most-voted nominations among
 * the last `window` signatures, most votes first, each with its newest vote's time and, when that
 * vote is public, its voter. Every signature counts, private ones included; a private voter is
 * never named. Two narrow steps: the bare scan, grouped here, then the people and shows of the
 * winners only.
 */
export async function listRecentlyVotedNominations(db: Db, input: { window: number; limit: number }): Promise<RecentlyVotedNomination[]> {
  const scan = await db
    .select({ podcastId: ns.podcastId, xHandle: ns.xHandle, nomineeProfileId: ns.nomineeProfileId, signerId: ns.signerId, isPublic: ns.isPublic, createdAt: ns.createdAt })
    .from(ns)
    .orderBy(desc(ns.createdAt))
    .limit(Math.min(Math.max(1, Math.trunc(input.window)), MAX_WINDOW));

  type Group = { podcastId: string; xHandle: string | null; nomineeProfileId: string; votes: number; voterId: string | null; lastVoteAt: string | null };
  const groups = new Map<string, Group>();
  for (const row of scan) {
    const key = `${row.podcastId}:${row.nomineeProfileId}`;
    let group = groups.get(key);
    if (!group) {
      // Rows arrive newest first: the first one seen is the group's newest vote. A private one keeps its time and names nobody.
      group = { podcastId: row.podcastId, xHandle: row.xHandle, nomineeProfileId: row.nomineeProfileId, votes: 0, voterId: row.isPublic === true ? row.signerId : null, lastVoteAt: row.createdAt };
      groups.set(key, group);
    }
    group.votes += 1;
  }
  const winners = Array.from(groups.values())
    .sort((a, b) => b.votes - a.votes)
    .slice(0, Math.min(Math.max(1, Math.trunc(input.limit)), MAX_LIMIT));
  if (!winners.length) return [];

  const ids = (values: (string | null)[]) => Array.from(new Set(values.filter((v): v is string => !!v)));
  const podcastIds = ids(winners.map((w) => w.podcastId));
  const nomineeIds = ids(winners.map((w) => w.nomineeProfileId));
  const voterIds = ids(winners.map((w) => w.voterId));
  const [shows, nominees, voters] = await Promise.all([
    db.select({ id: podcasts.id, slug: podcasts.slug, name: podcasts.name, imageUrl: podcasts.imageUrl }).from(podcasts).where(inArray(podcasts.id, podcastIds)),
    nomineeIds.length ? db.select(PERSON_COLUMNS).from(profiles).where(inArray(profiles.id, nomineeIds)) : Promise.resolve([] as RecentVotePerson[]),
    voterIds.length ? db.select(PERSON_COLUMNS).from(profiles).where(inArray(profiles.id, voterIds)) : Promise.resolve([] as RecentVotePerson[]),
  ]);
  const showById = new Map(shows.map((p) => [p.id, p]));
  const nomineeById = new Map(nominees.map((p) => [p.id, p]));
  const voterById = new Map(voters.map((p) => [p.id, p]));

  return winners.flatMap((w) => {
    const podcast = showById.get(w.podcastId);
    if (!podcast) return [];
    return [
      {
        podcast,
        xHandle: w.xHandle,
        nominee: nomineeById.get(w.nomineeProfileId) ?? null,
        votes: w.votes,
        lastVoteAt: w.lastVoteAt,
        lastVoter: w.voterId ? (voterById.get(w.voterId) ?? null) : null,
      },
    ];
  });
}
