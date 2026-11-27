import type { PledgeAllowedActions, PledgeContract } from "@/interfaces/pledge";

/**
 * THE SERVER'S FLAGS, READ BY A CLIENT AT LAST (P5-R8).
 *
 * `PledgeAllowedActions` ships eight booleans on every contract, computed by `getAllowedActions` and
 * attached by the mapper — and until this module, NO CLIENT READ THEM. The only reader repo-wide was
 * the server checking itself in `update-card.ts`. So every affordance was decided twice: once
 * server-side from the row, once client-side in `resolveRenewalPanelState` plus four inline JSX
 * conditions. They agreed by careful authorship rather than by construction, and they did not
 * entirely agree — see the note on `can_renew` below.
 *
 * THE COLLAPSE IS CAREFUL, NOT NAIVE, and that distinction is the whole ruling. The two sides are
 * deliberately non-identical:
 *
 *  - `getAllowedActions` omits the REACTIVATION WINDOW (`server.ts` around `can_reactivate`) because
 *    a pure mapper has no clock, and a contract cached in a query for even a few minutes would
 *    otherwise carry a window decision that has since expired. That comparison therefore stays
 *    client-side, in `isWithinReactivationWindow` below, evaluated at render.
 *  - It also omits the 180-DAY CEILING. That one cannot move client-side either: the ceiling anchors
 *    on the FIRST affirmation's `confirmed_at`, and `PledgeContract` carries no such field — only
 *    the route can read `podcast_pledge_consents`. So the ceiling stays the route's alone, and any
 *    surface offering renewal or reactivation promises that the ATTEMPT is available, never that it
 *    will succeed. Deleting either side of this would lose information; that is why the flags are the
 *    BASE and not the whole answer.
 *
 * WHAT THE FLAGS ARE NOT. They are advice to a renderer, not an authorization: every route re-checks.
 * A surface may therefore trust them to decide what to OFFER and must still render whatever refusal
 * comes back.
 */

/**
 * Every action refused. What a contract with no flags resolves to.
 *
 * FAIL-CLOSED IS THE POINT. `allowed_actions` is optional on `PledgeContract` because fixtures and
 * older callers build partial contracts, and the tempting fallback — recompute the flags on the
 * client — is exactly the duplication this module exists to end. Offering nothing on a contract the
 * server did not describe is the only answer that cannot be wrong about money. In practice it is
 * unreachable through the real routes: `mapPledgeRowToContract` attaches the flags unconditionally,
 * which `lib/pledging/__tests__/pledgeContractMapper.test.ts` pins.
 */
export const NO_PLEDGE_ACTIONS: PledgeAllowedActions = {
  can_cancel_later: false,
  can_retry: false,
  can_refund: false,
  can_pledge_more: false,
  can_renew: false,
  can_reactivate: false,
  can_reaffirm: false,
  can_update_card: false,
};

/** The one client-side reader of the server's flags. */
export function pledgeActions(
  pledge: Pick<PledgeContract, "allowed_actions"> | null | undefined
): PledgeAllowedActions {
  return pledge?.allowed_actions ?? NO_PLEDGE_ACTIONS;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * THE ONE CHECK THAT STAYS CLIENT-SIDE, and the annotation is required by P5-R8.
 *
 * `can_reactivate` answers "is this pledge in the lapsed state reactivation is defined from", which
 * is a property of the row. Whether the 30-day window is still open is a property of the CLOCK, and
 * the server deliberately does not answer it: a flag computed at fetch time and read at render time
 * would offer a reopen button minutes after the window shut, and the route would refuse with
 * `reactivation_window_closed`.
 *
 * A missing or unparseable `expires_at` is OUTSIDE the window rather than inside it. There is no date
 * to measure from, `checkReactivatable` refuses `!row.expires_at` for the same reason, and guessing
 * the generous direction would put a button in front of a fan that cannot work.
 */
export function isWithinReactivationWindow(
  expiresAt: string | null,
  now: string,
  reactivationWindowDays: number
): boolean {
  if (!expiresAt) return false;

  const expiresAtMs = new Date(expiresAt).getTime();
  if (Number.isNaN(expiresAtMs)) return false;

  return new Date(now).getTime() <= expiresAtMs + reactivationWindowDays * DAY_MS;
}
