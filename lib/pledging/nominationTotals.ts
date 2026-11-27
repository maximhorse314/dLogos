
/**
 * THE ONE BATCH READ every "Pledged $X" surface goes through (P6a U1).
 *
 * P6a puts a money chip on discovery cards and a per-row total on two
 * leaderboards. Each of those is a GRID, so the read has to be batched: a
 * per-card request turns one SSR loader into sixty sequential service-role
 * round trips. `get_nomination_pledge_totals` (migration 20260812100601)
 * answers a whole grid in one call, and this module is the only place the app
 * speaks to it -- so the key shape, the predicate choice and the D7 guard are
 * written down once instead of re-derived per loader.
 *
 * ## The display law this module makes structural
 *
 * P6a's first law is that a passive DISPLAY surface is HIDDEN at zero: never a
 * `$0`, never a `0 backers`, never an empty labelled slot. The RPC aggregates
 * over `podcast_pledges`, not over nominations, so a nomination with no
 * countable pledge produces NO ROW -- `totalsFor()` returns `null` for it and a
 * renderer has nothing to render. There is no zero anywhere in this path to
 * leak onto a card. During P6a, with `pledge_saving_enabled` false and zero
 * pledges in existence, every lookup returns `null` and every chip is absent.
 * That is the correct outcome, not an unfinished one.
 *
 * ## Why `pledge_counts_publicly` and not `pledge_on_leaderboard`
 *
 * A total is a statement about MONEY; a leaderboard NAMES a person. Nothing
 * here identifies anybody, so a backer who chose privacy still has their money
 * counted, and a curable declined charge still counts (P4-R2). Surfaces that
 * name a backer read a different function with a different predicate, and the
 * two legitimately disagree by exactly the private-and-failed set. Getting that
 * backwards publishes a private backer, which is the P5-C1 defect.
 *
 * ## D7, enforced here rather than remembered per call site
 *
 * A total never renders without its backer count, "because an amount without
 * its count reads as one whale". `backer_id` is nullable `ON DELETE SET NULL`,
 * so a nomination whose only backers deleted their accounts has money and no
 * countable backer. `totalsFor()` returns `null` in that case: a card with room
 * for only one number renders neither.
 */

/** One nomination's public pledge position. Both numbers or nothing. */
export interface NominationPledgeTotal {
  podcastId: string;
  /** `null` for a podcast-level ("general") pledge, which belongs to no card. */
  nomineeProfileId: string | null;
  /** The nominee's canonical `profiles.slug`; `null` for the podcast-level group. */
  nomineeSlug: string | null;
  totalAmountCents: number;
  backerCount: number;
}

/** The RPC's row shape, before it is validated into the interface above. */
interface RawTotalsRow {
  podcast_id: string | null;
  nominee_profile_id: string | null;
  nominee_slug?: string | null;
  total_amount_cents: number | string | null;
  backer_count: number | string | null;
}

/**
 * A read-only lookup over one batch. `null` from every accessor means "this
 * nomination has no public pledge position", which is the only thing a caller
 * needs to decide whether to mount a chip.
 */
export interface NominationPledgeTotals {
  /** The nomination-level position, or `null`. Never a zero. */
  totalsFor(podcastId: string, nomineeProfileId: string | null | undefined): NominationPledgeTotal | null;
  /**
   * The same position, found by the nominee's canonical `profiles.slug`.
   *
   * This exists because the discovery loaders never hold a profile id: their
   * card types are keyed `${podcast_id}:${slug || x_handle}`, from the nomination
   * RPCs that return a slug and no id. Deliberately NOT a handle lookup — an
   * X-less nominee has no handle, and two of them on one show would collide on
   * the empty string.
   */
  totalsForSlug(podcastId: string, nomineeSlug: string | null | undefined): NominationPledgeTotal | null;
  /**
   * Every row on one show, INCLUDING its podcast-level (`null` nominee) group.
   * The show-level aggregate sums these; omitting the general group would make
   * a podcast page's total quietly smaller than the money on the show.
   */
  rowsForPodcast(podcastId: string): NominationPledgeTotal[];
  /** Every row, in no particular order. For speaker-level aggregation. */
  all(): NominationPledgeTotal[];
  /** True when the batch found nothing at all, which is P6a's normal state. */
  isEmpty: boolean;
}

export const EMPTY_TOTALS: NominationPledgeTotals = {
  totalsFor: () => null,
  totalsForSlug: () => null,
  rowsForPodcast: () => [],
  all: () => [],
  isEmpty: true,
};

/** The map key. `null` nominee is a real group, so it needs a stable spelling. */
function keyFor(podcastId: string, nomineeProfileId: string | null | undefined): string {
  return `${podcastId}:${nomineeProfileId ?? "general"}`;
}

/**
 * Postgres `bigint` arrives over PostgREST as a string once it exceeds the
 * safe-integer range, and as a number below it. Both are coerced here, and a
 * value that is neither is treated as absent rather than as `NaN` reaching a
 * money formatter.
 */
function toCount(value: number | string | null): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Build the lookup from raw rows. Exported for tests and for any caller that
 * already holds the rows; `fetchNominationPledgeTotals` is the normal entry
 * point.
 *
 * THE D7 GUARD LIVES HERE. A row whose total is not positive, or whose backer
 * count is not positive, is DROPPED rather than stored -- so `totalsFor` cannot
 * hand a renderer half a claim. Both drops are deliberate:
 *   * total <= 0: nothing to say (and a negative total would be a data fault,
 *     not something to render as a chip);
 *   * backerCount <= 0 with money present: only reachable when every backer's
 *     account was deleted. D7 forbids the amount alone, and "$100 from 0
 *     backers" is worse than silence.
 */
export function buildNominationPledgeTotals(rows: RawTotalsRow[] | null | undefined): NominationPledgeTotals {
  const byKey = new Map<string, NominationPledgeTotal>();
  const bySlug = new Map<string, NominationPledgeTotal>();
  const byPodcast = new Map<string, NominationPledgeTotal[]>();

  for (const row of rows ?? []) {
    const podcastId = row?.podcast_id;
    if (!podcastId) continue;

    const totalAmountCents = toCount(row.total_amount_cents);
    const backerCount = toCount(row.backer_count);
    if (totalAmountCents === null || totalAmountCents <= 0) continue;
    if (backerCount === null || backerCount <= 0) continue;

    const entry: NominationPledgeTotal = {
      podcastId,
      nomineeProfileId: row.nominee_profile_id ?? null,
      nomineeSlug: row.nominee_slug ?? null,
      totalAmountCents,
      backerCount,
    };
    byKey.set(keyFor(podcastId, entry.nomineeProfileId), entry);
    if (entry.nomineeSlug) bySlug.set(keyFor(podcastId, entry.nomineeSlug), entry);
    const bucket = byPodcast.get(podcastId);
    if (bucket) bucket.push(entry);
    else byPodcast.set(podcastId, [entry]);
  }

  if (byKey.size === 0) return EMPTY_TOTALS;

  return {
    totalsFor: (podcastId, nomineeProfileId) =>
      byKey.get(keyFor(podcastId, nomineeProfileId)) ?? null,
    // A blank slug is NOT looked up. Falling through to the "general" key would
    // credit a nominee card with the show's podcast-level pledges.
    totalsForSlug: (podcastId, nomineeSlug) =>
      nomineeSlug ? bySlug.get(keyFor(podcastId, nomineeSlug)) ?? null : null,
    rowsForPodcast: (podcastId) => byPodcast.get(podcastId) ?? [],
    all: () => Array.from(byKey.values()),
    isEmpty: false,
  };
}

/**
 * The two card fields, spread-ready.
 *
 * Every discovery loader attaches the pair the same way, and it is a SPREAD of
 * an object that is EMPTY at zero rather than an assignment of two zeros. That
 * shape is the point: a card type declares both fields optional, so the absence
 * of money is the absence of the fields, and a renderer cannot be handed a zero
 * it then has to remember to hide. Four loaders doing this by hand is four
 * chances to write `?? 0`.
 */
export function pledgeCardFields(
  total: NominationPledgeTotal | null
): { pledgeTotalCents?: number; pledgeBackerCount?: number } {
  if (!total) return {};
  return { pledgeTotalCents: total.totalAmountCents, pledgeBackerCount: total.backerCount };
}

/**
 * A show-level or speaker-level aggregate over a set of rows.
 *
 * `nominationCount` counts the ROWS, which is what "$X pledged across N
 * nominations" means -- and it counts the podcast-level group as one, because
 * that money was pledged to the show rather than to a person and there is no
 * honest way to attribute it to a nominee.
 *
 * `backerCount` is deliberately ABSENT. Backer counts do not sum: one fan
 * backing three nominations on a show would be counted three times, and a
 * "12 backers" line that is really "12 pledges" is a claim about how many
 * people care. If a surface needs a real cross-nomination backer count it needs
 * its own `COUNT(DISTINCT backer_id)` read.
 */
export interface PledgeAggregate {
  totalAmountCents: number;
  nominationCount: number;
}

/** `null` when the set is empty, so an aggregate is hidden at zero like a chip. */
export function aggregateTotals(rows: NominationPledgeTotal[]): PledgeAggregate | null {
  if (rows.length === 0) return null;
  let totalAmountCents = 0;
  for (const row of rows) totalAmountCents += row.totalAmountCents;
  if (totalAmountCents <= 0) return null;
  return { totalAmountCents, nominationCount: rows.length };
}

export interface FetchNominationPledgeTotalsArgs {
  /** Shows to read. At least one of the two filters must be non-empty. */
  podcastIds?: Array<string | null | undefined> | null;
  /** People to read, across every show. */
  nomineeProfileIds?: Array<string | null | undefined> | null;
}


/* ── Boost totals, beside the pledge totals ─────────────────────────────────
 *
 * The money badges state both kinds, so the batch read grew a boost half. It is
 * a TABLE read rather than an RPC: `nomination_boosts` is a paid-checkout
 * ledger with no privacy predicate — every paid boost is public by
 * construction (the nomination page renders each one in its rotator), so
 * summing rows here invents no policy. Pledges stay on their RPC because their
 * counting predicate lives in the database on purpose.
 */

export interface NominationBoostTotal {
  podcastId: string;
  nomineeProfileId: string | null;
  xHandle: string | null;
  totalAmountCents: number;
  boosterCount: number;
}

export interface NominationBoostTotals {
  totalsFor: (podcastId: string, nomineeProfileId: string | null | undefined) => NominationBoostTotal | null;
  /** Handle-keyed lookup for cards that carry no profile id (canonical, no `@`). */
  totalsForHandle: (podcastId: string, xHandle: string | null | undefined) => NominationBoostTotal | null;
  isEmpty: boolean;
}

export const EMPTY_BOOST_TOTALS: NominationBoostTotals = {
  totalsFor: () => null,
  totalsForHandle: () => null,
  isEmpty: true,
};

interface RawBoostRow {
  podcast_id: string;
  nominee_profile_id: string | null;
  x_handle: string | null;
  amount_cents: number | string | null;
  profile_id: string | null;
}

export function buildNominationBoostTotals(rows: RawBoostRow[] | null | undefined): NominationBoostTotals {
  const byKey = new Map<string, NominationBoostTotal & { boosters: Set<string> }>();
  const handleIndex = new Map<string, string>();

  for (const row of rows ?? []) {
    if (!row?.podcast_id) continue;
    const amount = toCount(row.amount_cents);
    if (amount === null || amount <= 0) continue;

    const handle = row.x_handle ? row.x_handle.replace(/^@/, "").toLowerCase() : null;
    // Profile-first identity, handle as the legacy fallback — the same order the
    // boost tables themselves migrated through (20260611120000).
    const key = keyFor(row.podcast_id, row.nominee_profile_id ?? handle);

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        podcastId: row.podcast_id,
        nomineeProfileId: row.nominee_profile_id ?? null,
        xHandle: handle,
        totalAmountCents: 0,
        boosterCount: 0,
        boosters: new Set<string>(),
      };
      byKey.set(key, entry);
      if (handle) handleIndex.set(keyFor(row.podcast_id, handle), key);
    }
    entry.totalAmountCents += amount;
    // Distinct boosters where identity exists; an anonymous boost still counts as one.
    entry.boosters.add(row.profile_id ?? `anon-${entry.boosters.size}`);
    entry.boosterCount = entry.boosters.size;
  }

  if (byKey.size === 0) return EMPTY_BOOST_TOTALS;

  return {
    totalsFor: (podcastId, nomineeProfileId) =>
      byKey.get(keyFor(podcastId, nomineeProfileId)) ?? null,
    totalsForHandle: (podcastId, xHandle) => {
      if (!xHandle) return null;
      const canonical = xHandle.replace(/^@/, "").toLowerCase();
      const direct = byKey.get(keyFor(podcastId, canonical));
      if (direct) return direct;
      const indexed = handleIndex.get(keyFor(podcastId, canonical));
      return indexed ? byKey.get(indexed) ?? null : null;
    },
    isEmpty: false,
  };
}

/**
 * The two boost card fields, spread-ready — the same empty-at-zero shape as
 * `pledgeCardFields`, for the same reason: absence of money is absence of the
 * fields, and no renderer is handed a zero it has to remember to hide.
 */
export function boostCardFields(
  total: NominationBoostTotal | null
): { boostTotalCents?: number; boostBackerCount?: number } {
  if (!total) return {};
  return { boostTotalCents: total.totalAmountCents, boostBackerCount: total.boosterCount };
}
