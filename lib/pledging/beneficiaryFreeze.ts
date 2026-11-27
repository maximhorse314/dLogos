import type { ConditionalPledgeStatus } from "@/interfaces/pledge";

/**
 * THE LIVE CONDITIONAL LEGS — the TypeScript side of one rule that lives in SQL.
 *
 * `public.pledge_freezes_beneficiary` (20260817120000) is the single definition of
 * whether a pledge pins the charity its nomination names. Its first half is "the pledge
 * is LIVE": `status = 'confirmed'` paired with one of the legs below. Nothing in the app
 * re-derives the freeze — the admin beneficiaries route asks the database for it through
 * `nomination_beneficiary_freeze_counts` — but ONE list of these legs is still needed in
 * TypeScript, because admin-close has to SELECT the pledges it is going to revoke.
 *
 * THOSE TWO SETS ARE THE SAME SET, and that is not a coincidence: "a pledge close has to
 * deal with" and "a pledge that pins the charity" are the same question asked twice. If
 * they ever came apart, closing a nomination would leave behind a pledge that keeps the
 * beneficiary frozen while telling the operator the close succeeded — which is exactly
 * the dead end the freeze rewrite exists to remove.
 *
 * So this constant is held to the SQL rather than merely documented against it:
 * `lib/pledging/__tests__/beneficiaryFreezeAgreement.test.ts` parses the migration's
 * function body and fails if the memberships differ. Edit one, and that test sends you to
 * the other.
 *
 * `failed` is the arguable member and it is IN, in both places: a declined charge is
 * curable (P4-R2), the backer has withdrawn nothing, and the same consent naming this
 * charity can still be charged inside the grace window.
 */
export const LIVE_PLEDGE_CONDITIONAL_STATUSES: readonly ConditionalPledgeStatus[] = [
  // Card saved, waiting on the episode.
  "active",
  // Episode confirmed, charge queued.
  "scheduled_for_charge",
  // The charge mutex: claimed, Stripe has not answered.
  "charging",
  // A DECLINED charge, which is curable. Not a withdrawal.
  "failed",
];

/**
 * The conditional legs that, on their own, prove money was CAPTURED at some point.
 *
 * The second half of `pledge_freezes_beneficiary`, and the half that never lifts: one
 * charged donation freezes the assignment forever, because a refund does not un-name the
 * charity that received it. Exported for the same reason as the list above — so a reader
 * of either side finds the other — and pinned by the same agreement test.
 *
 * The database reads this from the pair AND from a succeeded `podcast_pledge_transactions`
 * row, which catches a captured send-now charge on a pledge whose conditional leg was
 * later canceled. No TypeScript caller needs that half today; if one ever does, it must
 * ask the database rather than re-deriving it here.
 */
export const EVER_CHARGED_PLEDGE_CONDITIONAL_STATUSES: readonly ConditionalPledgeStatus[] = [
  "charged",
  "refunded",
];
