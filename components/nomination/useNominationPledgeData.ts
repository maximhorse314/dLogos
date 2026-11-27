"use client";

import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PledgeStats } from "@/interfaces/pledge";
import type { NominationPledgeLeaderboard } from "@/interfaces/nominationPledgeLeaderboard";
import { nominationPledgeKeys } from "@/lib/queryKeys";
import { NOMINATION_PAGE_LIMITS } from "@/lib/nomination/pageLimits";
import { readLocalPledgeCents } from "@/lib/pledging/localPledge";

/**
 * The reads behind the Pledges section and the rail card.
 *
 * TanStack, per the old CLAUDE.md (superseded: docs/playbooks/actions.md §4), and net-new: the nomination page already mounts a QueryClient
 * (its gSSP dehydrates one), so these need no provider of their own.
 *
 * THE KEY FACTORY NOW LIVES IN `lib/queryKeys.ts` with every other one, which is what
 * the old CLAUDE.md asked for and what let getServerSideProps seed these two reads without
 * importing a component module to spell their keys.
 *
 * BOTH READS ARE NOMINEE-SCOPED AND SEND THE PROFILE ID. The stats route used to accept a
 * handle only, which meant an X-less nominee sent nothing and was answered with the WHOLE
 * SHOW's total (S9). Sending the profile id is what makes these two surfaces correct for a
 * nominee who has no X account, which the boost card -- gated on `speakerXHandle` -- still is
 * not.
 */

/** Re-exported so the surfaces that already import it from here keep working. */
export { nominationPledgeKeys };

const EMPTY_STATS: PledgeStats = {
  total_amount_cents: 0,
  pledge_count: 0,
  unique_backers: 0,
  private_backer_count: 0,
};

const EMPTY_BOARD: NominationPledgeLeaderboard = { entries: [], named_backer_count: 0 };

// The mirror is read, not watched: it only changes from another page (the pledge
// flow) or alongside a state change of this one (revoke), so a render re-reads it.
const noopSubscribe = () => () => {};
const noPledgeOnServer = () => 0;

/**
 * HOW MANY BOARD ROWS EVERY SURFACE READS. NOT a completeness claim — a podium size.
 *
 * IT USED TO BE 50, RAISED FROM AN EARLIER 5 that made a real pledge invisible in two
 * places at once (reported 2026-08-19): the board is ranked by AMOUNT, so a $10 direct
 * pledge on a board whose top five ran $150–$25 fell off the end of the array, and this
 * same array fed BOTH the Supporters section's "Pledging" tab AND the supporters rail's
 * per-signer pledge amount (merged in on profile id). The rail's need was a POINT LOOKUP
 * ("did this specific visible person pledge") being served by a ranked, truncated list —
 * the wrong tool for that job — so a low-ranked pledger read as a plain voter with $0
 * while the total above still counted their money.
 *
 * The rail's half of that bug is now fixed properly, not by raising this number:
 * `get_nomination_pledged_profile_ids` (20260918130000) attaches a correct
 * `pledge_amount_cents` directly onto each visible signature row, computed against
 * exactly those signer ids, regardless of rank. See the nomination page's
 * `supporterRows` useMemo. This read is therefore ONLY a podium now, capped to the
 * deepest of its three consumers' own display caps — never a value bigger than what
 * anything actually shows:
 *
 *  - the Pledges section's fan stack (`max={7}`) is the deepest, so 7 is the number;
 *  - its activity list only slices to 8, but that's recency-sorted over this same
 *    amount-ranked pool, so a couple of rows past the fan stack's own max still helps
 *    without changing the shape of the trade-off (a slightly smaller pool to re-sort);
 *  - the Supporters section's "Pledging" tab reveals INITIAL_PAGE_SIZE/PAGE_SIZE (6) at
 *    a time and is honestly labeled "top N of M", never "all backers" — 7 rows gives it
 *    exactly one "Show more" click's worth of headroom past its first page of 6.
 *
 * A board longer than this is still truncated; `namedBackerCount` is what a surface says
 * so with. Reading past it for the Pledging tab needs an offset the RPC does not take —
 * not needed while that tab is honest about being a podium, not a full roster.
 *
 * Re-exported from `lib/nomination/pageLimits.ts`, where the value now lives
 * alongside every other page-size constant. It had to move: this module is
 * `"use client"`, and a Server Component importing a constant from a client
 * module receives a client reference proxy instead of the number, which
 * serializes into an RPC arg as `{}` and fails at runtime against Postgres —
 * type-checks and builds fine, so nothing catches it before the DB call.
 * Server callers (the App Router nomination route) import from the pure
 * module directly; this re-export keeps every existing client caller working
 * unchanged.
 */
export const FULL_BOARD_LIMIT = NOMINATION_PAGE_LIMITS.pledgeBoard;

async function readEnvelope<T>(url: string, fallback: T): Promise<T> {
  const res = await fetch(url);
  const json = await res.json();
  // A refusal is not data. Returning the fallback would render "no backers yet" over a read
  // that failed, so the query rejects and its `isError` reaches the surface.
  if (!json?.success) {
    throw new Error(json?.error || "request_failed");
  }
  return (json.data as T) ?? fallback;
}

/**
 * The privacy figures the section's sentences are built from.
 *
 * EXTRACTED AS A PURE FUNCTION because the surface tests mock this whole hook, so the
 * arithmetic had no test that could fail: a mutation putting the old
 * `unique_backers - named_backer_count` subtraction back SURVIVED the entire component suite.
 * A surviving mutation is information about a test's aim, not proof the code is fine.
 *
 * The rule it encodes: a sentence about a CHOICE is counted from the people who made it.
 * `private_backer_count` is measured by the stats RPC over `pledge_counts_publicly` rows
 * carrying `is_public = false`. It is never derived from the board's size, because the board
 * uses `pledge_on_leaderboard` -- a different population that excludes `(confirmed, failed)`
 * and lists null-backer pledges one per pledge, so the difference between them contains
 * people who chose nothing.
 */
export function derivePrivacyFigures(
  stats: Pick<PledgeStats, "unique_backers" | "private_backer_count">
): { privateBackerCount: number; allBackersPrivate: boolean } {
  const privateBackerCount = Math.max(0, stats.private_backer_count);
  return {
    privateBackerCount,
    // Strictly "every countable backer chose privacy". An empty board is NOT evidence of
    // this: it is equally empty when the only countable pledges are declined charges.
    allBackersPrivate: stats.unique_backers > 0 && privateBackerCount >= stats.unique_backers,
  };
}

export interface NominationPledgeDataArgs {
  podcastId?: string | null;
  nomineeProfileId?: string | null;
  /** Off entirely when the show is not taking pledges, so no request is made at all. */
  enabled: boolean;
  /**
   * Board rows to read. Defaults to `FULL_BOARD_LIMIT` and every caller should leave it
   * there: the limit is part of the query key, so a caller that picks its own number buys
   * the page a second request for the same board.
   */
  leaderboardLimit?: number;
}

export interface NominationPledgeData {
  stats: PledgeStats;
  board: NominationPledgeLeaderboard;
  isLoading: boolean;
  isError: boolean;
  /**
   * The viewer's own pledge in cents, from the local mirror (S7).
   *
   * 0 ON THE SERVER AND THROUGH HYDRATION (useSyncExternalStore's server snapshot): this page
   * is server-rendered, so a localStorage read in the hydrating render produces markup the
   * client disagrees with, which is the g116 class of defect this component family has
   * already shipped twice.
   */
  myPledgeCents: number;
  /**
   * How many backers chose NOT to be named. Straight from the stats RPC, which measures it.
   *
   * IT USED TO BE `unique_backers - named_backer_count`, and that subtraction mixed two
   * populations: `unique_backers` counts over `pledge_counts_publicly` (which includes
   * `(confirmed, failed)`) while the board counts over `pledge_on_leaderboard` (which does
   * not, and which lists null-backer pledges one per pledge). So a named backer whose charge
   * declined was reported to fans as having chosen privacy, and a deleted account skewed it
   * the other way. A sentence about a choice has to be counted from the people who made it.
   */
  privateBackerCount: number;
  /**
   * True only when EVERY countable backer chose privacy, so the "every backer" sentence can
   * never fire over a board that is empty for some other reason.
   */
  allBackersPrivate: boolean;
  /**
   * How many backers the board can NAME IN TOTAL, counted by the RPC BEFORE the limit.
   *
   * It is what a surface listing the board compares `entries.length` against to know it is
   * showing everyone. Never `entries.length` itself, which is the truncated number.
   */
  namedBackerCount: number;
}

export function useNominationPledgeData({
  podcastId,
  nomineeProfileId,
  enabled,
  leaderboardLimit = FULL_BOARD_LIMIT,
}: NominationPledgeDataArgs): NominationPledgeData {
  const ready = Boolean(enabled && podcastId && nomineeProfileId);

  const statsQuery = useQuery({
    queryKey: nominationPledgeKeys.stats(podcastId ?? "", nomineeProfileId ?? ""),
    queryFn: () =>
      readEnvelope<PledgeStats>(
        `/api/v2/podcasts/${podcastId}/pledge-stats?nominee_profile_id=${encodeURIComponent(
          nomineeProfileId ?? ""
        )}`,
        EMPTY_STATS
      ),
    enabled: ready,
    staleTime: 60_000,
  });

  const boardQuery = useQuery({
    queryKey: nominationPledgeKeys.leaderboard(
      podcastId ?? "",
      nomineeProfileId ?? "",
      leaderboardLimit
    ),
    queryFn: () =>
      readEnvelope<NominationPledgeLeaderboard>(
        `/api/v2/podcasts/${podcastId}/pledge-leaderboard?nominee_profile_id=${encodeURIComponent(
          nomineeProfileId ?? ""
        )}&limit=${leaderboardLimit}`,
        EMPTY_BOARD
      ),
    enabled: ready,
    staleTime: 60_000,
  });

  // 0 on the server and through hydration, the local mirror on the client after that.
  const myPledgeCents = useSyncExternalStore(
    noopSubscribe,
    () => readLocalPledgeCents(podcastId, nomineeProfileId),
    noPledgeOnServer
  );

  const stats = statsQuery.data ?? EMPTY_STATS;
  const board = boardQuery.data ?? EMPTY_BOARD;

  return {
    stats,
    board,
    isLoading: ready && (statsQuery.isLoading || boardQuery.isLoading),
    isError: statsQuery.isError || boardQuery.isError,
    myPledgeCents,
    namedBackerCount: board.named_backer_count,
    ...derivePrivacyFigures(stats),
  };
}
