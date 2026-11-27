import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { nominationBoosts as nb } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields } from "@/db/bundle";

export interface MyBoostRow {
  podcast_id: string;
  nominee_profile_id: string | null;
  x_handle: string | null;
  amount_cents: number;
  paid_at: string | null;
}

/** One completed boost as `paidBoostsQuery` selects it (awaited or inside a bundle's JSON). */
interface RawPaidBoost {
  podcastId: string;
  nomineeProfileId: string | null;
  xHandle: string | null;
  amountCents: number;
  paidAt: string | null;
}

/**
 * One profile's COMPLETED boosts across every nomination, newest first (max 500), as a builder
 * (`db/bundle.ts`): the runner and a bundle (`jsonRows`) read the same rows, mapped by `toMyBoostRow`.
 * Callers own scoping: this answers for whatever profile id it is given (the home dashboard passes the
 * viewer's own).
 */
export function paidBoostsQuery(db: Db, { profileId }: { profileId: string }) {
  // paid_at NOT NULL is what distinguishes a completed boost from a checkout session that was
  // started and abandoned. Counting the latter would tell a fan they had boosted when no money moved.
  const page = db
    .select({
      sortAt: sql<string>`${nb.paidAt}`.as("sort_at"),
      ...jsonFields({ podcastId: nb.podcastId, nomineeProfileId: nb.nomineeProfileId, xHandle: nb.xHandle, amountCents: nb.amountCents, paidAt: nb.paidAt }),
    })
    .from(nb)
    .where(and(eq(nb.profileId, profileId), isNotNull(nb.paidAt)))
    .orderBy(desc(nb.paidAt))
    .limit(500)
    .as("page");
  // The page's rows numbered in its order (`n`, for a bundle's `jsonRows`), never a window before the limit.
  return db
    .select({
      podcastId: page.podcastId,
      nomineeProfileId: page.nomineeProfileId,
      xHandle: page.xHandle,
      amountCents: page.amountCents,
      paidAt: page.paidAt,
      n: sql<number>`row_number() over (order by ${page.sortAt} desc)`.as("n"),
    })
    .from(page)
    .orderBy(desc(page.sortAt));
}

export const toMyBoostRow = (r: RawPaidBoost): MyBoostRow => ({
  podcast_id: r.podcastId,
  nominee_profile_id: r.nomineeProfileId,
  x_handle: r.xHandle,
  amount_cents: r.amountCents,
  paid_at: r.paidAt,
});

/** One profile's COMPLETED boosts (`paidBoostsQuery`). */
export async function listPaidBoosts(db: Db, { profileId }: { profileId: string }): Promise<MyBoostRow[]> {
  return ((await paidBoostsQuery(db, { profileId })) as RawPaidBoost[]).map(toMyBoostRow);
}

export { startBoostCheckout, type BoostCheckoutResponse, type StartBoostCheckoutInput } from "./checkout";
export { getBackerPaidBoost, getBoostStatus, hasPaidBackerBoost, type BoostStatus, type BoostStatusResponse, type PaidBoostFact } from "./status";
export {
  boostBoardColumns,
  boostedCentsQuery,
  boostListQuery,
  boostSummaryQuery,
  getBoostedProfileIds,
  getBoostSummary,
  getNominationBoostBoard,
  getNominationPageBoosting,
  getViewerBoostTotal,
  viewerBoostTotalQuery,
  listBoostHistory,
  listPaidBoostRows,
  paidBoostRowsQuery,
  toNominationBoostRow,
  toNominationPageBoosting,
  type BoostBoardRaw,
  type BoostListRow,
  type BoostHistoryItem,
  type NominationBoostRow,
  type NominationBoostSubject,
  type NominationPageBoosting,
} from "./reads";
