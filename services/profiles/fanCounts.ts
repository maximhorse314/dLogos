import { and, eq, sql } from "drizzle-orm";
import { nominationSignatures as ns } from "@/db/schema";
import type { Db } from "@/db/client";
import type { IdRef } from "@/db/bundle";
import type { FanVoteCounts } from "./types";

/**
 * A fan's two public totals, in one statement: the votes they cast and the distinct nominees they
 * voted for (`get_podcast_nomination_votes_count` with the fan as voter, both ways it was
 * called). Public signatures only, as the RPC returned them under the anon client's RLS: a
 * private vote never counts on a public profile.
 */
export async function getFanVoteCounts(db: Db, { profileId }: { profileId: string }): Promise<FanVoteCounts> {
  const [row] = await fanVoteCountsQuery(db, { profileId });
  return toFanVoteCounts(row);
}

/** `getFanVoteCounts`' builder (unawaited, `db/bundle.ts`): one row. `profileId` in hand or an `IdRef`. Map with `toFanVoteCounts`. */
export function fanVoteCountsQuery(db: Db, { profileId }: { profileId: IdRef }) {
  return db
    .select({ votes: sql<number>`count(*)::int`.as("votes"), nominees: sql<number>`count(distinct ${ns.nomineeProfileId})::int`.as("nominees") })
    .from(ns)
    .where(and(eq(ns.signerId, profileId), eq(ns.isPublic, true)));
}

/** One `fanVoteCountsQuery` row (awaited or from a bundle's JSON; none reads as zeros). */
export function toFanVoteCounts(row: { votes?: unknown; nominees?: unknown } | null | undefined): FanVoteCounts {
  return { votes: Number(row?.votes ?? 0), nominees: Number(row?.nominees ?? 0) };
}
