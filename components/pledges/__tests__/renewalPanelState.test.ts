import {
  panelHasAction,
  resolveRenewalPanelState,
  type RenewalPanelState,
} from "@/components/pledges/renewalPanelState";
import { NO_PLEDGE_ACTIONS } from "@/components/pledges/pledgeActions";
import type { PledgeContract } from "@/interfaces/pledge";
import { PLEDGE_RENEWAL_LIMIT } from "@/lib/pledging/copy";
import { checkRenewable, PLEDGE_REACTIVATION_WINDOW_DAYS } from "@/lib/pledging/renewal";
import { getAllowedActions } from "@/lib/pledging/server";

const NOW = "2026-09-01T03:00:00.000Z";
const DAY_MS = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(new Date(NOW).getTime() + days * DAY_MS).toISOString();

type Row = Parameters<typeof resolveRenewalPanelState>[0];

const live: Omit<Row, "allowed_actions"> = {
  status: "confirmed",
  conditional_status: "active",
  expires_at: at(10),
  renewal_count: 0,
  reaffirmation_required_at: null,
};

/**
 * THE FIXTURE'S FLAGS COME FROM THE SERVER'S OWN FUNCTION (P5-R8), never from a hand-written literal.
 *
 * That is the point of the collapse: the panel now reads `allowed_actions`, so a fixture that invented
 * them could assert the panel agrees with a rule nobody runs. Deriving them with `getAllowedActions`
 * means every case below is driven by the real eligibility rule, and a change to that rule shows up
 * here as a failing test rather than as a client and a server that quietly disagree.
 */
function resolve(over: Partial<Row> = {}, now = NOW): RenewalPanelState {
  const row = { ...live, ...over } as Row;
  const allowed_actions =
    "allowed_actions" in over
      ? over.allowed_actions
      : getAllowedActions({
          status: row.status,
          conditional_status: row.conditional_status,
          renewal_count: row.renewal_count,
          reaffirmation_required_at: row.reaffirmation_required_at,
        });

  return resolveRenewalPanelState(
    { ...row, allowed_actions } as Row,
    now,
    PLEDGE_REACTIVATION_WINDOW_DAYS
  );
}

describe("resolveRenewalPanelState", () => {
  /*
   * RESTATED, not relaxed (Ankit, 2026-08-13): the extend card is off, so the branch that
   * offered it now falls through. The name says what the resolver does today, and the
   * assertion is the one that would catch the offer coming back by accident.
   */
  it("offers no renewal on a live pledge, because the extend card is off", () => {
    expect(resolve()).toEqual({ kind: "not_applicable" });
  });

  /**
   * THE FOUR EDGE STATES §8.3-11 NAMES. A fan arriving from a reminder sent up to 90 days ago is
   * very likely to be in one of these, so each gets its own answer rather than a disabled button.
   */
  it("says already renewed once the one renewal is spent", () => {
    expect(resolve({ renewal_count: PLEDGE_RENEWAL_LIMIT })).toEqual({
      kind: "already_renewed",
      expiresAt: at(10),
    });
  });

  it("says the episode was confirmed while the email was in flight", () => {
    for (const conditional of ["scheduled_for_charge", "charging"] as const) {
      expect(resolve({ conditional_status: conditional })).toEqual({ kind: "episode_confirmed" });
    }
  });

  it("says the pledge is settled when it was closed, charged or refunded", () => {
    expect(resolve({ status: "canceled", conditional_status: "canceled" })).toEqual({
      kind: "settled",
      reason: "revoked",
    });
    expect(resolve({ conditional_status: "charged" })).toEqual({
      kind: "settled",
      reason: "charged",
    });
    expect(resolve({ status: "refunded" })).toEqual({ kind: "settled", reason: "refunded" });
  });

  /**
   * R3 OUTRANKS THE RENEWAL, and the order is the contract rather than a preference: extending the
   * window on an authorization a card-brand change has voided extends something that does not cover
   * the charge. The renew route refuses in the same order, so the panel and the route agree.
   */
  it("asks for a re-affirmation ahead of a renewal when both apply", () => {
    expect(resolve({ reaffirmation_required_at: NOW, reaffirmation_reason: "card_brand_changed" })).toEqual({
      kind: "needs_reaffirmation",
      expiresAt: at(10),
      reason: "card_brand_changed",
      canConfirm: true,
    });

    // Even with the renewal already spent, the re-affirmation is what it names.
    expect(
      resolve({
        reaffirmation_required_at: NOW,
        reaffirmation_reason: "card_brand_changed",
        renewal_count: PLEDGE_RENEWAL_LIMIT,
      })
    ).toEqual({
      kind: "needs_reaffirmation",
      expiresAt: at(10),
      reason: "card_brand_changed",
      canConfirm: true,
    });
  });

  /**
   * M11: THE STATE IS DERIVED FROM THE TIMESTAMP, SO IT MUST CARRY WHATEVER REASON SET IT. The panel
   * hardcoded "Your card details changed" for every reaffirmation, and the first non-card reason
   * would have stated a false cause to a fan about their own money.
   */
  it("carries a reason it does not recognise, and a missing one, rather than assuming the card", () => {
    expect(
      resolve({ reaffirmation_required_at: NOW, reaffirmation_reason: "some_future_reason" })
    ).toMatchObject({ kind: "needs_reaffirmation", reason: "some_future_reason" });

    expect(resolve({ reaffirmation_required_at: NOW })).toMatchObject({
      kind: "needs_reaffirmation",
      reason: null,
    });
  });

  describe("a closed window", () => {
    it("offers reactivation inside its window and states the deadline from the row", () => {
      const state = resolve({ expires_at: at(-5), conditional_status: "expired", status: "expired" });
      expect(state).toEqual({ kind: "window_closed", expiresAt: at(-5), canReactivate: true });
    });

    it("stops offering it past the reactivation window", () => {
      const state = resolve({
        expires_at: at(-(PLEDGE_REACTIVATION_WINDOW_DAYS + 1)),
        conditional_status: "expired",
        status: "expired",
      });
      expect(state).toEqual({
        kind: "window_closed",
        expiresAt: at(-(PLEDGE_REACTIVATION_WINDOW_DAYS + 1)),
        canReactivate: false,
      });
    });

    /**
     * A pledge whose date has passed but whose columns have not been swept yet is CLOSED to the fan.
     * The display reconciler runs on a schedule, so trusting `conditional_status` alone would offer
     * a renewal the route refuses at its own window guard.
     */
    it("treats a past date as closed even before the sweeper has run", () => {
      const state = resolve({ expires_at: at(-1), conditional_status: "active" });
      expect(state.kind).toBe("window_closed");
    });
  });

  /**
   * CHECKED BEFORE THE EXPIRY, deliberately: a staged pledge past its deadline is a charge problem
   * for an operator, not a renewal decision for a fan, and offering reactivation there would invite
   * someone to restart a pledge whose episode already happened.
   */
  it("reports a confirmed episode ahead of a passed deadline", () => {
    expect(resolve({ conditional_status: "scheduled_for_charge", expires_at: at(-3) })).toEqual({
      kind: "episode_confirmed",
    });
  });

  it("says nothing applies to a draft or an unarmed pledge", () => {
    expect(resolve({ status: "pending", conditional_status: "none" })).toEqual({
      kind: "not_applicable",
    });
    expect(resolve({ status: "failed", conditional_status: "none" })).toEqual({
      kind: "not_applicable",
    });
  });

  /**
   * P5-R7 MADE THIS CASE REACHABLE. While `mapPledgeRowToContract` synthesized `now + 90 days` for a
   * null column, every contract arriving here carried a date and this branch did not exist. With the
   * row reported honestly a live pledge can have no window, and it fell through to `can_renew` and
   * rendered an "Extend this pledge" button the route refuses: `checkRenewable` answers
   * `pledge_window_closed` for `!row.expires_at`, and `reaffirm.ts` refuses the same way.
   */
  describe("an unassigned window", () => {
    it("offers nothing on a live pledge with no deadline", () => {
      expect(resolve({ expires_at: null })).toEqual({ kind: "not_applicable" });
    });

    it("offers nothing when the column cannot be parsed", () => {
      expect(resolve({ expires_at: "not-a-date" })).toEqual({ kind: "not_applicable" });
    });

    it("stands down rather than asking for terms it cannot state a deadline in", () => {
      expect(resolve({ expires_at: null, reaffirmation_required_at: NOW })).toEqual({
        kind: "not_applicable",
      });
    });

    /**
     * A LAPSED pledge with no date is still lapsed, because both axes say so. It reports no date and
     * no reopen offer: `checkReactivatable` also refuses `!row.expires_at`, so a button here would be
     * advertising a refusal.
     */
    it("still reports a lapsed pledge as closed, with no date and no reopen offer", () => {
      expect(
        resolve({ expires_at: null, status: "expired", conditional_status: "expired" })
      ).toEqual({ kind: "window_closed", expiresAt: null, canReactivate: false });
    });
  });

  /**
   * RESTATED, NOT BENT (P5-R8). This test used to assert "still offers renewal on a curable failed
   * charge" and expect `can_renew`. That was a client claim the server has always refused:
   * `checkRenewable` returns `pledge_not_renewable` for anything whose `conditional_status` is not
   * `active`, so the panel offered an "Extend this pledge" button and the route said no. Nothing
   * caught it because no client read the flags.
   *
   * The server is right on the merits too. `(confirmed, failed)` is reached by a charge ATTEMPT, which
   * only happens after the episode is confirmed, so the window has stopped mattering and extending it
   * buys the fan nothing. What helps is a working card.
   *
   * The route's refusal is asserted here directly rather than described, so this test fails if either
   * side moves.
   */
  describe("a declined charge is a cure, not a renewal", () => {
    it("routes a failed charge to the cure and states nothing was charged", () => {
      expect(resolve({ conditional_status: "failed" })).toEqual({
        kind: "charge_failed",
        expiresAt: at(10),
        canUpdateCard: true,
        canRetry: true,
      });
    });

    it("agrees with the route, which refuses to renew that pair", () => {
      const refusal = checkRenewable(
        { status: "confirmed", conditional_status: "failed", expires_at: at(10), renewal_count: 0 },
        NOW
      );
      expect(refusal).toEqual({ renewable: false, refusal: "pledge_not_renewable" });
    });

    /** R3 still outranks it: a voided authorization has to be re-affirmed before anything else. */
    it("asks for the re-affirmation first when both apply", () => {
      expect(
        resolve({ conditional_status: "failed", reaffirmation_required_at: NOW })
      ).toMatchObject({ kind: "needs_reaffirmation" });
    });

    /**
     * `can_retry` is false while a re-affirmation is outstanding, and `can_update_card` is not, so the
     * cure a fan is offered follows the server's rule rather than the panel's guess.
     */
    it("offers only the cures the flags allow", () => {
      const state = resolve({
        conditional_status: "failed",
        allowed_actions: { ...NO_PLEDGE_ACTIONS, can_update_card: true },
      });
      expect(state).toEqual({
        kind: "charge_failed",
        expiresAt: at(10),
        canUpdateCard: true,
        canRetry: false,
      });
      expect(panelHasAction(state)).toBe(true);
    });
  });

  /**
   * FAIL-CLOSED (P5-R8). A contract carrying no flags offers nothing, rather than the client
   * recomputing them — which is the duplication the ruling exists to end. Unreachable through the real
   * routes, because the mapper always attaches them.
   */
  describe("a contract with no flags", () => {
    it("offers no renewal at all", () => {
      expect(resolve({ allowed_actions: undefined })).toEqual({ kind: "not_applicable" });
    });

    it("offers no reactivation on a lapsed pledge", () => {
      expect(
        resolve({
          status: "expired",
          conditional_status: "expired",
          expires_at: at(-5),
          allowed_actions: undefined,
        })
      ).toEqual({ kind: "window_closed", expiresAt: at(-5), canReactivate: false });
    });

    /** Explanations still render: a settled pledge is settled whatever the flags say. */
    it("still explains a terminal state", () => {
      expect(
        resolve({ conditional_status: "charged", allowed_actions: undefined })
      ).toEqual({ kind: "settled", reason: "charged" });
    });
  });

  /**
   * EVERY branch that has a deadline states it FROM THE ROW. S23: a renewed pledge makes
   * `PLEDGE_EXPIRY_WINDOW_DAYS` a lie, and this is the surface that renews, so a derived date here
   * would be the first place the lie surfaced.
   */
  /*
   * The S23 guard, kept alive on a state that still carries a date now that `can_renew`
   * no longer resolves: the point was never the renewal offer, it was that a rendered
   * date is the ROW'S and never a per-request 90-day guess.
   */
  it("reports the row's own date, never a derived one", () => {
    const odd = "2027-01-19T11:22:33.000Z";
    const state = resolve({ expires_at: odd, renewal_count: PLEDGE_RENEWAL_LIMIT });
    expect(state).toEqual({ kind: "already_renewed", expiresAt: odd });
  });

  it("is pure: the same row and clock give the same answer in any timezone", () => {
    const original = process.env.TZ;
    try {
      const answers = ["UTC", "America/Los_Angeles", "Asia/Tokyo"].map((zone) => {
        process.env.TZ = zone;
        return JSON.stringify(resolve());
      });
      expect(new Set(answers).size).toBe(1);
    } finally {
      process.env.TZ = original;
    }
  });
});

describe("panelHasAction", () => {
  it("is true exactly for the states that carry one", () => {
    const withAction: RenewalPanelState[] = [
      { kind: "can_renew", expiresAt: at(10) },
      {
        kind: "needs_reaffirmation",
        expiresAt: at(10),
        reason: "card_brand_changed",
        canConfirm: true,
      },
      { kind: "window_closed", expiresAt: at(-2), canReactivate: true },
      { kind: "charge_failed", expiresAt: at(10), canUpdateCard: true, canRetry: false },
      { kind: "charge_failed", expiresAt: at(10), canUpdateCard: false, canRetry: true },
    ];
    const withoutAction: RenewalPanelState[] = [
      { kind: "already_renewed", expiresAt: at(10) },
      { kind: "episode_confirmed" },
      { kind: "window_closed", expiresAt: at(-40), canReactivate: false },
      { kind: "settled", reason: "revoked" },
      { kind: "not_applicable" },
      /**
       * P5-R8: a state whose eligibility flags are all false carries no action. Both of these are
       * reachable — a re-affirmation on a pledge whose conditional status no card can sit behind, and
       * a declined charge on a pledge the server will neither retry nor re-card.
       */
      { kind: "needs_reaffirmation", expiresAt: at(10), reason: null, canConfirm: false },
      { kind: "charge_failed", expiresAt: at(10), canUpdateCard: false, canRetry: false },
    ];

    for (const state of withAction) expect(panelHasAction(state)).toBe(true);
    for (const state of withoutAction) expect(panelHasAction(state)).toBe(false);
  });

  /**
   * COVERAGE IS STRUCTURAL: every `kind` in the union appears in one of the two lists above, so a
   * state added without a decision about its action fails here rather than silently rendering an
   * explanation with no way forward.
   */
  it("covers every kind in the union", () => {
    /*
     * `can_renew` is DELIBERATELY ABSENT (Ankit, 2026-08-13): the extend card is off, so
     * no row resolves to it. The member stays in the union — the mechanism, the route and
     * the one-renewal limit all still exist — and this list is what would notice if the
     * offer came back without anyone deciding to restore it.
     */
    const kinds: Array<RenewalPanelState["kind"]> = [
      "needs_reaffirmation",
      "charge_failed",
      "already_renewed",
      "episode_confirmed",
      "window_closed",
      "settled",
      "not_applicable",
    ];

    const reachable = new Set<RenewalPanelState["kind"]>();
    const rows: Array<[Partial<Row>, string]> = [
      [{}, NOW],
      [{ reaffirmation_required_at: NOW }, NOW],
      [{ conditional_status: "failed" }, NOW],
      [{ renewal_count: PLEDGE_RENEWAL_LIMIT }, NOW],
      [{ conditional_status: "charging" }, NOW],
      [{ expires_at: at(-1) }, NOW],
      [{ status: "canceled" as PledgeContract["status"] }, NOW],
      [{ status: "pending" as PledgeContract["status"], conditional_status: "none" }, NOW],
    ];

    for (const [over, now] of rows) reachable.add(resolve(over, now).kind);
    expect(Array.from(reachable).sort()).toEqual([...kinds].sort());
    // The offer is unreachable, not merely unlisted.
    expect(reachable.has("can_renew")).toBe(false);
  });
});
