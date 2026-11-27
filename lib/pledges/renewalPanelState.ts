import type { PledgeContract } from "@/interfaces/pledge";
import { PLEDGE_RENEWAL_LIMIT } from "@/lib/pledging/copy";
import { isWithinReactivationWindow, pledgeActions } from "./pledgeActions";

/**
 * WHAT THE CONFIRM SURFACE OFFERS, as a pure function of the pledge row.
 *
 * §7 of the plan: the renewal reminder email links to `/pledges`, so a control has to be there or
 * the email points at nothing. This is the FUNCTIONAL FLOOR; the designed experience is P5's. What
 * matters here is that every state a fan can arrive in is answered honestly rather than falling
 * through to a disabled button with no explanation.
 *
 * PURE AND ROW-DERIVED, for two reasons. The dates it reports come from the ROW and never from
 * `PLEDGE_EXPIRY_WINDOW_DAYS` (S23: a renewed pledge makes that constant a lie, and this is the
 * surface that renews). And a fan arriving from a reminder sent up to 90 days ago is very likely to
 * be in a state the email could not have known about, so the resolution has to be computed at read
 * time from what the row says now, not inferred from the fact that they clicked a link.
 *
 * THE FOUR EDGE STATES §8.3-11 NAMES are the reason this is a function and not an `&&` in JSX:
 * already renewed, confirmed-while-the-email-was-in-flight, pledging closed, and a card that needs
 * re-affirming. Each gets its own sentence, because "you cannot do that" tells a fan nothing about
 * which of the four happened or what to do next.
 */
/**
 * EVERY DATE THIS UNION CARRIES IS NULLABLE (P5-R7). The mapper reports `expires_at` as
 * `string | null` now, so a state that typed its deadline as `string` would only be describing the
 * pledges whose window happens to be assigned. A null reaches the panel as "we cannot name your
 * deadline", which is a sentence, not a blank.
 */
export type RenewalPanelState =
  /** Renewable now. The only state with a renew action. */
  | { kind: "can_renew"; expiresAt: string | null }
  /**
   * R3. Something voided the authorization for a later charge, so the fan must affirm again BEFORE
   * the window can be extended. Offered first, and alone: renewing on top of a voided authorization
   * would extend something that does not cover the charge.
   *
   * `reason` IS CARRIED RATHER THAN ASSUMED (M11). The state is derived from
   * `reaffirmation_required_at` alone, which any future reason will also set, while the panel
   * hardcoded "Your card details changed" for every one of them — a false cause stated to a fan about
   * their own money. The webhook already anticipates a second reason (its own test exercises a
   * `"some_future_reason"` value), so the panel has to be able to say "these terms need confirming"
   * without inventing why.
   */
  | {
      kind: "needs_reaffirmation";
      expiresAt: string | null;
      reason: string | null;
      /** `can_reaffirm`. The state says what happened; the flag says whether it can be acted on. */
      canConfirm: boolean;
    }
  /**
   * A conditional charge was ATTEMPTED and declined, so the episode already happened and the window
   * has stopped being the question (P5-R8). The cure is a working card, not an extension — which is
   * what `checkRenewable` has always said and what this panel used to contradict.
   */
  | {
      kind: "charge_failed";
      /** The outer bound on the cure, not the cure deadline itself. See the resolver's note. */
      expiresAt: string | null;
      canUpdateCard: boolean;
      canRetry: boolean;
    }
  /** Already used the one renewal the consent clause offers. */
  | { kind: "already_renewed"; expiresAt: string | null }
  /**
   * The episode was confirmed while the reminder sat in the queue, so the pledge is staged or
   * charging and the window is no longer the thing that matters.
   */
  | { kind: "episode_confirmed" }
  /** Lapsed. Reactivation is a different act, so it says so rather than offering renew. */
  | { kind: "window_closed"; expiresAt: string | null; canReactivate: boolean }
  /** Terminal: revoked, closed by an admin, charged, or refunded. */
  | { kind: "settled"; reason: "revoked" | "charged" | "refunded" }
  /** Not a live conditional pledge at all (a draft, or a failed arming). */
  | { kind: "not_applicable" };

/**
 * `expires_at` is stated in every branch that has one, deliberately: the fan's next question after
 * any of these sentences is "so what is my deadline", and the row is the only honest source.
 *
 * THE SERVER'S FLAGS DECIDE WHAT IS OFFERED; THIS FUNCTION DECIDES WHAT IS SAID (P5-R8). The
 * eligibility booleans come from `allowed_actions`, computed once server-side, so a button here and
 * a guard in a route cannot disagree. What stays local is everything a flag cannot express: WHICH of
 * several unofferable situations a fan is actually in (a flag says false, not why), the resolution
 * ORDER between them, and the one comparison against a clock. Read `pledgeActions.ts` for why the
 * reactivation window and the 180-day ceiling are the two the flags deliberately omit.
 */
export function resolveRenewalPanelState(
  pledge: Pick<
    PledgeContract,
    | "status"
    | "conditional_status"
    | "expires_at"
    | "renewal_count"
    | "reaffirmation_required_at"
    | "reaffirmation_reason"
    | "allowed_actions"
  >,
  now: string,
  reactivationWindowDays: number
): RenewalPanelState {
  const actions = pledgeActions(pledge);
  const nowMs = new Date(now).getTime();
  const parsedExpiresAt = pledge.expires_at ? new Date(pledge.expires_at).getTime() : null;
  // An unparseable column is as unusable as an absent one, and treating it as a date would put
  // "Invalid Date" in front of a fan on the surface that renews their authorization.
  const expiresAtMs =
    parsedExpiresAt !== null && !Number.isNaN(parsedExpiresAt) ? parsedExpiresAt : null;

  // Terminal states first: nothing below them is offerable, and a fan who revoked and then clicked
  // an old reminder needs to be told the pledge is closed rather than shown a renew button.
  if (pledge.status === "canceled" || pledge.conditional_status === "canceled") {
    return { kind: "settled", reason: "revoked" };
  }
  if (pledge.status === "refunded" || pledge.conditional_status === "refunded") {
    return { kind: "settled", reason: "refunded" };
  }
  if (pledge.conditional_status === "charged") {
    return { kind: "settled", reason: "charged" };
  }

  /**
   * CONFIRMED-WHILE-THE-EMAIL-WAS-IN-FLIGHT. `scheduled_for_charge` and `charging` both mean the
   * episode happened, which is the condition the pledge named, so the window has stopped being the
   * live question. Checked BEFORE the expiry, because a staged pledge past its deadline is a charge
   * problem for an operator and not a renewal decision for the fan.
   */
  if (
    pledge.conditional_status === "scheduled_for_charge" ||
    pledge.conditional_status === "charging"
  ) {
    return { kind: "episode_confirmed" };
  }

  /**
   * THE LAPSE BRANCH SITS ABOVE THE `confirmed` REQUIREMENT, and its first draft did not — which the
   * suite caught immediately. P4's sweeper writes BOTH axes, so a lapsed pledge has
   * `status = 'expired'`, and requiring `confirmed` first sent every genuinely lapsed pledge to
   * `not_applicable`: the reactivation offer would have been unreachable for exactly the pledges it
   * exists for, while the only rows that reached it were ones the sweeper had not caught yet.
   *
   * FOUR ways in now, and the fourth is the server's own answer: `can_reactivate`, which is true for
   * exactly the both-axes lapse the sweeper writes. The other three stay because the flag cannot
   * cover them — either axis reading `expired` on its own, or a date that has passed while the
   * sweeper has not run. The sweeper is a display reconciler on a schedule, not the authority, so
   * trusting the columns alone would offer a renewal the route refuses at its own window guard.
   */
  if (
    actions.can_reactivate ||
    pledge.status === "expired" ||
    pledge.conditional_status === "expired" ||
    (expiresAtMs !== null && expiresAtMs <= nowMs)
  ) {
    /**
     * ELIGIBILITY FROM THE FLAG, THE WINDOW FROM THE CLOCK (P5-R8). `can_reactivate` says the row is
     * in the state reactivation is defined from; `isWithinReactivationWindow` says whether the 30
     * days are still open, which the server deliberately does not answer because a flag computed at
     * fetch time and read at render time would offer a reopen button after the window shut.
     *
     * The 180-day ceiling can also refuse a reactivation, and it stays the route's alone: its anchor
     * is the first affirmation's `confirmed_at`, which no contract carries. So this promises the
     * attempt is available, never that it will succeed.
     */
    const canReactivate =
      actions.can_reactivate &&
      isWithinReactivationWindow(pledge.expires_at, now, reactivationWindowDays);

    /**
     * The date is reported only when the column carries a usable one (P5-R7). A lapsed pledge whose
     * `expires_at` is null or unparseable is still closed and still not reactivatable, but naming a
     * day it closed on would be inventing the one fact this state turns on.
     */
    return {
      kind: "window_closed",
      expiresAt: expiresAtMs !== null ? pledge.expires_at : null,
      canReactivate,
    };
  }

  // Everything below is about a LIVE pledge, so a draft or a failed arming stops here.
  if (pledge.status !== "confirmed") {
    return { kind: "not_applicable" };
  }

  if (pledge.conditional_status !== "active" && pledge.conditional_status !== "failed") {
    return { kind: "not_applicable" };
  }

  /**
   * AN UNASSIGNED WINDOW OFFERS NOTHING, and the S23 fix is what made this reachable (P5-R7).
   *
   * While the mapper synthesized a date, `expiresAtMs` was never null and this case did not exist.
   * With the row reported honestly, a live pledge whose column is null fell straight through to
   * `can_renew` and rendered an "Extend this pledge" button the route refuses: `checkRenewable`
   * returns `pledge_window_closed` for `!row.expires_at`, and `reaffirm.ts` refuses the same way.
   * So the panel stands down and `pledgeWindow`'s unassigned notice is the one sentence about it,
   * rather than two surfaces describing the same gap differently.
   */
  if (expiresAtMs === null) {
    return { kind: "not_applicable" };
  }

  /**
   * R3 OUTRANKS THE RENEWAL, and the order is the contract: a fan whose card brand changed AND
   * whose window is closing needs to affirm first, because extending a voided authorization
   * extends nothing. The renew route refuses in the same order.
   *
   * THE STATE IS DERIVED FROM THE TIMESTAMP, THE ACTION FROM THE FLAG (P5-R8). A pledge with
   * `reaffirmation_required_at` set is in this state whatever else is true of it, because that is the
   * fact a fan has to be told; whether the confirm button appears is `can_reaffirm`, which also
   * requires the pledge to be confirmed and its conditional status to be one a card can sit behind.
   */
  if (pledge.reaffirmation_required_at) {
    return {
      kind: "needs_reaffirmation",
      expiresAt: pledge.expires_at,
      reason: pledge.reaffirmation_reason ?? null,
      canConfirm: actions.can_reaffirm,
    };
  }

  /**
   * A DECLINED CHARGE IS A CURE, NOT A RENEWAL, and this branch is where P5-R8 found the two sides
   * genuinely DISAGREEING rather than merely deciding twice.
   *
   * The panel used to answer `can_renew` for `(confirmed, failed)` — its own test asserted "still
   * offers renewal on a curable failed charge" — while `checkRenewable` refuses anything whose
   * `conditional_status` is not `active` with `pledge_not_renewable`. So the button was there and the
   * route said no. Nobody noticed because no client read the flags.
   *
   * The server is right and the panel was wrong, and not by a technicality: `(confirmed, failed)` is
   * reached by a charge ATTEMPT, which happens only after the episode is confirmed. At that point the
   * window has stopped mattering and extending it buys nothing. What helps is a working card, which is
   * what this state offers.
   *
   * The deadline is stated as an outer bound rather than as the cure deadline, deliberately. The real
   * window is `min(decline + 7 days, expires_at)` and its anchor is the LEDGER's latest failed charge,
   * which no contract carries — so the client can only honestly say the pledge closes by `expires_at`
   * at the latest. `renderPledgeChargeFailed` states the exact date, because the server computes it.
   */
  if (pledge.conditional_status === "failed") {
    return {
      kind: "charge_failed",
      expiresAt: pledge.expires_at,
      canUpdateCard: actions.can_update_card,
      canRetry: actions.can_retry,
    };
  }

  /**
   * The LIMIT is read locally because it explains WHY, which a false flag cannot. `can_renew` is one
   * boolean over four conditions, so a fan whose renewal is spent and a fan whose terms need
   * confirming would both see the same nothing. This branch names the spent renewal, and the flag
   * below still decides whether a button appears.
   */
  if ((pledge.renewal_count ?? 0) >= PLEDGE_RENEWAL_LIMIT) {
    return { kind: "already_renewed", expiresAt: pledge.expires_at };
  }

  /**
   * ELIGIBILITY IS THE SERVER'S (P5-R8). Everything above named a situation; this is the only branch
   * that offers the renew action, so it is the one that has to agree with `checkRenewable`. Falling
   * through to `not_applicable` when the flag is false is what makes the fail-closed default safe: a
   * contract the server did not describe offers nothing rather than a button that would be refused.
   */
  /*
   * THE EXTEND CARD IS OFF (Ankit, 2026-08-13). The purple "This pledge stays open
   * until X. You can extend it once." panel is gone from /pledges: while charging is
   * off, a fan is being asked to re-affirm a window against a charge that cannot yet
   * happen, and it was the loudest thing on a page whose subject is the pledge itself.
   *
   * SCOPED TO THIS ONE STATE, deliberately. The panel owns six others — the declined
   * charge and its card-update cure among them (P5-R8) — and removing the whole panel
   * would leave a fan whose charge failed with no way to fix it. So the branch falls
   * through to `not_applicable` and every other state renders exactly as before.
   *
   * THE MECHANISM IS UNTOUCHED: `checkRenewable`, the route, and the one-renewal limit
   * all still exist, so restoring the offer is this branch and nothing else. What a fan
   * loses meanwhile is the ability to extend a window from the UI — worth revisiting
   * before charging goes live, since an expiring pledge then has real consequence.
   */
  return { kind: "not_applicable" };
}

/**
 * True when the state carries an action the fan can take here.
 *
 * Each entry reads the state's OWN eligibility field rather than re-deriving one, so this function and
 * the panel cannot disagree about whether a button should exist (P5-R8).
 */
export function panelHasAction(state: RenewalPanelState): boolean {
  return (
    state.kind === "can_renew" ||
    (state.kind === "needs_reaffirmation" && state.canConfirm) ||
    (state.kind === "window_closed" && state.canReactivate) ||
    (state.kind === "charge_failed" && (state.canUpdateCard || state.canRetry))
  );
}
