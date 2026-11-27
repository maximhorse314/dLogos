import { PLEDGE_DECLINE_GRACE_DAYS, PLEDGE_RENEWAL_LIMIT } from "@/lib/pledging/copy";
import { PLEDGE_EXPIRY_WINDOW_DAYS, PLEDGE_MAX_TOTAL_WINDOW_DAYS } from "@/lib/pledging/shared";

/**
 * RENEWAL, REACTIVATION AND RE-AFFIRMATION (D6, §6, R3, R4).
 *
 * A NEW FILE ON PURPOSE. Renewal needs a service function and `service.ts` belongs to another
 * track this phase, so putting it there would mean two tracks editing one file. It imports
 * `recordPledgeConsent` read-only, exactly as P3's `communications.ts` imported what it needed.
 *
 * WHY RENEWAL CANNOT GO THROUGH `consent.ts`. That route refuses anything but
 * `status = 'pending'` with `409 consent_not_open`, and the refusal is load-bearing rather than
 * incidental: it is what freezes a pledge's `consent_*` columns at confirmation, which is what
 * lets the charge claim trust them (R9). A renewal affirms consent on a CONFIRMED pledge, so it
 * needs its own writer and must not relax that gate.
 *
 * THE ARITHMETIC IS THE INTERESTING PART, and it is a promise already made rather than a policy
 * chosen here. Clause 6 of the hashed v2 consent preimage says, in the operative sentence a
 * backer affirmed: "That window can be renewed once with your confirmation, and no pledge stays
 * open longer than 180 days from the day you confirm it." So:
 *
 *  - ONE renewal, capped by the database (`renewal_count BETWEEN 0 AND 1`) because that half of
 *    the promise is expressible as a constraint.
 *  - The 180-day ceiling is arithmetic THIS module does, because a CHECK cannot reach the
 *    consents table for its anchor.
 *  - The anchor is the EARLIEST `podcast_pledge_consents.confirmed_at`, derived rather than
 *    stored: the consents table is immutable, so the value cannot drift, and a derived value
 *    needs no backfill and no write-once enforcement.
 */

/** Renewal refusals. One code per reason, each mapping to one sentence a fan can act on. */
export type PledgeRenewalRefusal =
  | "pledge_not_found"
  | "pledge_not_renewable"
  | "renewal_limit_reached"
  | "pledge_window_closed"
  | "reaffirmation_required"
  | "consent_terms_unavailable"
  | "renewal_would_not_extend"
  | "first_affirmation_missing";

export type PledgeReactivationRefusal =
  | "pledge_not_found"
  | "pledge_not_reactivatable"
  | "reactivation_window_closed"
  | "consent_terms_unavailable"
  | "total_window_exhausted";

export type PledgeReaffirmationRefusal =
  | "pledge_not_found"
  | "reaffirmation_not_required"
  | "pledge_window_closed"
  | "consent_terms_unavailable";

/**
 * How long after a lapse a pledge may be reactivated (§6's sibling to renewal).
 *
 * Shorter than the pledge window on purpose: reactivation resurrects an authorization the fan has
 * already watched expire, so the further past the lapse it happens the less the original affirmation
 * resembles what they would agree to now. Thirty days keeps it inside the same month's card
 * statement, and the 180-day ceiling refuses reactivation independently once the total window is
 * spent.
 *
 * Ratified as provisional ruling R10 in the plan's rulings section, and vetoable by changing this
 * one constant.
 */
export const PLEDGE_REACTIVATION_WINDOW_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function addDays(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * DAY_MS).toISOString();
}

export interface RenewedExpiry {
  /** The new `expires_at`. */
  expiresAt: string;
  /** True when the 180-day ceiling bound the result rather than the 90-day window. */
  cappedByTotalWindow: boolean;
  /** Whole days added, for the event payload. Can legitimately be fewer than 90. */
  extendedByDays: number;
}

/**
 * R4's `LEAST(now + 90 days, first affirmation + 180 days)`.
 *
 * WHICH SIDE BINDS, MEASURED RATHER THAN ASSUMED, because the plan and the spec both expected the
 * ceiling to bite on renewal and it cannot.
 *
 * A renewal requires `now < expires_at`, and `expires_at = draft + 90` with `draft <= affirmed`,
 * so `now < affirmed + 90` and therefore `now + 90 < affirmed + 180` at every legal renewal
 * instant. `renewal.test.ts` walks all ~4,095 of them (90 draft-to-affirmation gaps by up to 90
 * renewal days) and the ceiling binds at none. So R4's open question 4 — "a late-affirmed pledge
 * gets less than 90 more days on renewal" — describes a state the renewal path cannot reach, and
 * a renewal never shortchanges a late-affirmed backer.
 *
 * THE CEILING'S REAL CASE IS REACTIVATION, which resumes from a date already past `affirmed + 90`
 * and therefore hits it at 30 of the 31 instants inside the reactivation window. That is where
 * the promise does work, and it is also why `checkReactivatable` can REFUSE on the ceiling while
 * renewal only ever caps.
 *
 * The `LEAST` ships either way: it is the sentence the fan affirmed, it is cheap, and it is the
 * only thing standing between an admin-edited `expires_at` and an unbounded window. Every surface
 * renders the RESULT from the row (S23) rather than explaining the arithmetic, and
 * `getPledgeExpiryWindowLabel` would lie here.
 *
 * Pure, and the clock is a parameter. A renewal's date is compared against a consent artifact, so
 * it must be testable at a fixed instant.
 */
export function computeRenewedExpiry(input: {
  /** Earliest `podcast_pledge_consents.confirmed_at` for this pledge. */
  firstConfirmedAt: string;
  /** The renewal instant. */
  now: string;
  windowDays?: number;
  totalWindowDays?: number;
}): RenewedExpiry {
  const windowDays = input.windowDays ?? PLEDGE_EXPIRY_WINDOW_DAYS;
  const totalWindowDays = input.totalWindowDays ?? PLEDGE_MAX_TOTAL_WINDOW_DAYS;

  const nowMs = new Date(input.now).getTime();
  const fromWindow = nowMs + windowDays * DAY_MS;
  const ceiling = new Date(input.firstConfirmedAt).getTime() + totalWindowDays * DAY_MS;

  const cappedByTotalWindow = ceiling < fromWindow;
  const chosenMs = cappedByTotalWindow ? ceiling : fromWindow;

  return {
    expiresAt: new Date(chosenMs).toISOString(),
    cappedByTotalWindow,
    // Floored, not rounded: reporting "90 days" for 89.6 would overstate the extension in the
    // one field an operator reads to explain a date to a fan.
    extendedByDays: Math.floor((chosenMs - nowMs) / DAY_MS),
  };
}

/**
 * The curable window after a decline (§8.2), and the EARLIER of two dates is always the answer.
 *
 * A grace period cannot outlive the authorization it is trying to use: the consent authorizes a
 * charge "on or before {expiry}", so seven days of grace on a pledge with two days left would
 * promise five days nobody agreed to. The decline notice states this date and nothing else.
 */
export function computeCureDeadline(input: {
  declinedAt: string;
  expiresAt: string;
  graceDays?: number;
}): { deadline: string; boundedByExpiry: boolean } {
  const graceEnd = new Date(input.declinedAt).getTime() + (input.graceDays ?? PLEDGE_DECLINE_GRACE_DAYS) * DAY_MS;
  const expiry = new Date(input.expiresAt).getTime();
  const boundedByExpiry = expiry < graceEnd;

  return {
    deadline: new Date(boundedByExpiry ? expiry : graceEnd).toISOString(),
    boundedByExpiry,
  };
}

/**
 * Is this pledge renewable, and if not, why? Pure, so the route's refusal ladder is testable
 * without a database and the reasons stay in one order.
 *
 * ORDER IS THE CONTRACT, most actionable first: a fan whose pledge is both past its window and
 * already renewed should be told the window closed, because that is the fact that determines
 * what they can do next (start a new pledge), while "already renewed" would send them looking
 * for a renew button that would not have helped.
 */
export interface RenewabilityRow {
  status?: string | null;
  conditional_status?: string | null;
  renewal_count?: number | null;
  expires_at?: string | null;
  reaffirmation_required_at?: string | null;
}

export function checkRenewable(
  row: RenewabilityRow,
  now: string
): { renewable: true } | { renewable: false; refusal: PledgeRenewalRefusal } {
  if (row.status !== "confirmed" || row.conditional_status !== "active") {
    return { renewable: false, refusal: "pledge_not_renewable" };
  }

  if (!row.expires_at || new Date(row.expires_at).getTime() <= new Date(now).getTime()) {
    // A lapsed pledge is REACTIVATED, not renewed. Two paths because they are different acts:
    // renewal extends a live authorization, reactivation resurrects a dead one.
    return { renewable: false, refusal: "pledge_window_closed" };
  }

  if ((row.renewal_count ?? 0) >= PLEDGE_RENEWAL_LIMIT) {
    return { renewable: false, refusal: "renewal_limit_reached" };
  }

  /**
   * R3. A pledge whose card brand changed needs a FRESH AFFIRMATION before anything else, and
   * renewal is not that: it would extend a window on an authorization that no longer covers a
   * merchant-initiated charge. Refusing here sends the fan to the re-affirmation instead.
   */
  if (row.reaffirmation_required_at) {
    return { renewable: false, refusal: "reaffirmation_required" };
  }

  return { renewable: true };
}

export function checkReactivatable(
  row: RenewabilityRow & { cancelled_at?: string | null },
  now: string,
  firstConfirmedAt: string | null
): { reactivatable: true } | { reactivatable: false; refusal: PledgeReactivationRefusal } {
  if (row.status !== "expired" || row.conditional_status !== "expired") {
    return { reactivatable: false, refusal: "pledge_not_reactivatable" };
  }

  const nowMs = new Date(now).getTime();

  if (!row.expires_at || nowMs > new Date(row.expires_at).getTime() + PLEDGE_REACTIVATION_WINDOW_DAYS * DAY_MS) {
    return { reactivatable: false, refusal: "reactivation_window_closed" };
  }

  /**
   * The 180-day ceiling binds reactivation too, and this is the case where it can REFUSE rather
   * than merely cap: a pledge affirmed 175 days ago has five days of authorized life left, and
   * resurrecting it for five days serves nobody. The fan starts a new pledge, with a new
   * affirmation, which is what the ceiling is for.
   */
  if (firstConfirmedAt) {
    const ceiling = new Date(firstConfirmedAt).getTime() + PLEDGE_MAX_TOTAL_WINDOW_DAYS * DAY_MS;
    if (ceiling <= nowMs) {
      return { reactivatable: false, refusal: "total_window_exhausted" };
    }
  }

  return { reactivatable: true };
}
