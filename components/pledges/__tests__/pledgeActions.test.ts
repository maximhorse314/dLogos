import {
  NO_PLEDGE_ACTIONS,
  isWithinReactivationWindow,
  pledgeActions,
} from "@/components/pledges/pledgeActions";
import type { PledgeAllowedActions } from "@/interfaces/pledge";
import { getAllowedActions } from "@/lib/pledging/server";
import {
  PLEDGE_REACTIVATION_WINDOW_DAYS,
  checkReactivatable,
  checkRenewable,
} from "@/lib/pledging/renewal";

/**
 * P5-R8. Two things are pinned here and they pull in opposite directions, which is the whole reason
 * the ruling calls the collapse "careful, not naive":
 *
 *  1. The client must not hold a SECOND copy of the eligibility rule. `pledgeActions` reads the
 *     server's flags and, absent them, offers nothing.
 *  2. The client must still hold the ONE check the flags deliberately omit. The reactivation window is
 *     a comparison against a clock, and a flag computed at fetch time and read at render time would
 *     offer a reopen button after the window shut.
 *
 * Deleting either side loses information, so both are tested, and the second is tested against the
 * route's own guard rather than against a restatement of it.
 */

const NOW = "2026-09-01T03:00:00.000Z";
const DAY_MS = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(new Date(NOW).getTime() + days * DAY_MS).toISOString();

describe("pledgeActions — fail closed", () => {
  it("offers nothing when the contract carries no flags", () => {
    expect(pledgeActions({ allowed_actions: undefined })).toEqual(NO_PLEDGE_ACTIONS);
    expect(pledgeActions(null)).toEqual(NO_PLEDGE_ACTIONS);
    expect(pledgeActions(undefined)).toEqual(NO_PLEDGE_ACTIONS);
  });

  it("refuses every action in the closed default, with no exceptions", () => {
    expect(Object.values(NO_PLEDGE_ACTIONS).every((flag) => flag === false)).toBe(true);
  });

  /**
   * STRUCTURAL COVERAGE. A ninth flag added to `PledgeAllowedActions` without a decision about its
   * closed default fails here, rather than defaulting to `undefined` and reading as permissive at the
   * one call site that forgets to check it.
   */
  it("names every flag the interface declares", () => {
    const live = getAllowedActions({ status: "confirmed", conditional_status: "active" });
    expect(Object.keys(NO_PLEDGE_ACTIONS).sort()).toEqual(Object.keys(live).sort());
  });

  it("passes the server's flags through untouched", () => {
    const flags: PledgeAllowedActions = { ...NO_PLEDGE_ACTIONS, can_update_card: true };
    expect(pledgeActions({ allowed_actions: flags })).toBe(flags);
  });
});

describe("isWithinReactivationWindow — the one check that stays client-side", () => {
  it("is open inside the window and shut past it", () => {
    expect(isWithinReactivationWindow(at(-1), NOW, PLEDGE_REACTIVATION_WINDOW_DAYS)).toBe(true);
    expect(
      isWithinReactivationWindow(
        at(-(PLEDGE_REACTIVATION_WINDOW_DAYS + 1)),
        NOW,
        PLEDGE_REACTIVATION_WINDOW_DAYS
      )
    ).toBe(false);
  });

  it("is open exactly at the boundary, matching the route's inclusive comparison", () => {
    expect(
      isWithinReactivationWindow(
        at(-PLEDGE_REACTIVATION_WINDOW_DAYS),
        NOW,
        PLEDGE_REACTIVATION_WINDOW_DAYS
      )
    ).toBe(true);
  });

  /**
   * AGREES WITH THE ROUTE, asserted against `checkReactivatable` rather than described. If either
   * side's comparison moves, this fails instead of a fan meeting a refusal behind a button that
   * looked available.
   */
  it("agrees with checkReactivatable on both sides of the window", () => {
    const lapsed = (expiresAt: string) => ({
      status: "expired",
      conditional_status: "expired",
      expires_at: expiresAt,
      renewal_count: 0,
    });

    const inside = at(-1);
    expect(isWithinReactivationWindow(inside, NOW, PLEDGE_REACTIVATION_WINDOW_DAYS)).toBe(true);
    expect(checkReactivatable(lapsed(inside), NOW, null)).toEqual({ reactivatable: true });

    const outside = at(-(PLEDGE_REACTIVATION_WINDOW_DAYS + 1));
    expect(isWithinReactivationWindow(outside, NOW, PLEDGE_REACTIVATION_WINDOW_DAYS)).toBe(false);
    expect(checkReactivatable(lapsed(outside), NOW, null)).toEqual({
      reactivatable: false,
      refusal: "reactivation_window_closed",
    });
  });

  /**
   * A MISSING DATE IS OUTSIDE, NOT INSIDE. There is nothing to measure from, and `checkReactivatable`
   * refuses `!row.expires_at` for the same reason, so guessing the generous direction would put a
   * button in front of a fan that cannot work.
   */
  it("treats an absent or unparseable date as outside the window", () => {
    expect(isWithinReactivationWindow(null, NOW, PLEDGE_REACTIVATION_WINDOW_DAYS)).toBe(false);
    expect(isWithinReactivationWindow("not-a-date", NOW, PLEDGE_REACTIVATION_WINDOW_DAYS)).toBe(
      false
    );
    expect(
      checkReactivatable(
        { status: "expired", conditional_status: "expired", expires_at: null },
        NOW,
        null
      )
    ).toEqual({ reactivatable: false, refusal: "reactivation_window_closed" });
  });
});

/**
 * THE DISAGREEMENT P5-R8 WENT LOOKING FOR. Before this phase the panel and `getAllowedActions` both
 * decided renewal, and they did not match on `(confirmed, failed)`. This asserts the flag is now the
 * only answer, for every pair the panel can reach.
 */
describe("the flags and the route agree on renewal", () => {
  const pairs: Array<[string, string]> = [
    ["confirmed", "active"],
    ["confirmed", "failed"],
    ["confirmed", "scheduled_for_charge"],
    ["confirmed", "charging"],
    ["confirmed", "charged"],
    ["expired", "expired"],
    ["pending", "none"],
  ];

  it.each(pairs)("can_renew matches checkRenewable for (%s, %s)", (status, conditional) => {
    const row = {
      status,
      conditional_status: conditional,
      expires_at: at(10),
      renewal_count: 0,
      reaffirmation_required_at: null,
    };

    const flags = getAllowedActions({
      status: status as never,
      conditional_status: conditional as never,
      renewal_count: 0,
      reaffirmation_required_at: null,
    });

    expect(flags.can_renew).toBe(checkRenewable(row, NOW).renewable === true);
  });
});
