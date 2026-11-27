import { getDb, type Db } from "@/db/client";
import {
  buildNominationBoostTotals,
  buildNominationPledgeTotals,
  EMPTY_BOOST_TOTALS,
  EMPTY_TOTALS,
  type FetchNominationPledgeTotalsArgs,
  type NominationBoostTotals,
  type NominationPledgeTotals,
} from "@/lib/pledging/nominationTotals";
import { listPaidBoostRows } from "@/services/boosts/reads";
import { listNominationPledgeTotals } from "./public";

/**
 * THE GRIDS' MONEY BADGES: one batch read of public pledge totals (and paid boost totals) for the
 * nominations a grid shows, by show or by nominee. Aggregates only, nobody named. NEVER THROWS: a
 * grid must render its cards when the money read fails; the empty lookup renders exactly as "no
 * money" does, which claims nothing (the lookup builders are `lib/pledging/nominationTotals.ts`).
 */

function dedupe(values: Array<string | null | undefined> | null | undefined): string[] {
  if (!values || values.length === 0) return [];
  return Array.from(new Set(values.filter((v): v is string => typeof v === "string" && v.length > 0)));
}

export async function fetchNominationPledgeTotals(db: Db, args: FetchNominationPledgeTotalsArgs): Promise<NominationPledgeTotals> {
  const podcastIds = dedupe(args.podcastIds);
  const nomineeProfileIds = dedupe(args.nomineeProfileIds);
  if (podcastIds.length === 0 && nomineeProfileIds.length === 0) return EMPTY_TOTALS;
  try {
    return buildNominationPledgeTotals(await listNominationPledgeTotals(db, { podcastIds, nomineeProfileIds }));
  } catch (err) {
    console.error("[pledging] nomination pledge totals read failed", err);
    return EMPTY_TOTALS;
  }
}

export async function fetchNominationBoostTotals(db: Db, args: FetchNominationPledgeTotalsArgs): Promise<NominationBoostTotals> {
  const podcastIds = dedupe(args.podcastIds);
  const nomineeProfileIds = dedupe(args.nomineeProfileIds);
  if (podcastIds.length === 0 && nomineeProfileIds.length === 0) return EMPTY_BOOST_TOTALS;
  try {
    return buildNominationBoostTotals(await listPaidBoostRows(db, { podcastIds, nomineeProfileIds }));
  } catch (err) {
    console.error("[pledging] boost totals read threw", err);
    return EMPTY_BOOST_TOTALS;
  }
}

/** The SSR loaders' entry point (they hold no `db`): the pledge totals for a grid. */
export async function loadNominationPledgeTotals(args: FetchNominationPledgeTotalsArgs): Promise<NominationPledgeTotals> {
  return fetchNominationPledgeTotals(await getDb(), args);
}

/** Both kinds of money in one call, side by side (the badges state pledges and boosts together). */
export async function loadNominationMoneyTotals(args: FetchNominationPledgeTotalsArgs): Promise<{ pledges: NominationPledgeTotals; boosts: NominationBoostTotals }> {
  const db = await getDb();
  const [pledges, boosts] = await Promise.all([fetchNominationPledgeTotals(db, args), fetchNominationBoostTotals(db, args)]);
  return { pledges, boosts };
}

/** Both kinds of money from rows a bundle already read (`getDiscoveryBundle`'s `money`): the lookups `loadNominationMoneyTotals` builds. */
export function moneyFromRows(rows: { pledges: Parameters<typeof buildNominationPledgeTotals>[0]; boosts: Parameters<typeof buildNominationBoostTotals>[0] }): {
  pledges: NominationPledgeTotals;
  boosts: NominationBoostTotals;
} {
  return { pledges: buildNominationPledgeTotals(rows.pledges), boosts: buildNominationBoostTotals(rows.boosts) };
}
