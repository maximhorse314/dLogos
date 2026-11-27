import {
  BOOST_AMOUNT_STEPS_USD,
  BOOST_MAX_USD,
  BOOST_MIN_USD,
  estimateBoostReach,
  isValidBoostAmountCents,
} from "@/lib/boost/constants";
import { BOOST_RALLY_COPY, formatPledgeMoney } from "./pledgeLogic";

/**
 * The boost takeover's pure half: the copy, the amount rules and the rally
 * decision, kept out of the components so each is pinned without a render.
 *
 * It mirrors `pledgeLogic` where the two acts genuinely share a shape (a
 * ladder of presets, a custom amount, a rally step keyed on whether the money
 * actually landed) and deliberately does NOT restate what boost does not have:
 * no beneficiary, no fee receipt, no consent preimage, no cadence, no charge
 * condition. A boost is charged today, in Stripe's own checkout, and every
 * sentence here says only that.
 */

/* ── Amount ────────────────────────────────────────────────────────── */

/**
 * The tiles the step offers. A subset of the slider's 35 steps — six rungs is
 * a choice, thirty-five is a scroll — with the custom field covering the rest.
 * Every value is on the shared ladder, so the API's validity rule cannot
 * disagree with a tile.
 */
const BOOST_PRESETS_USD: readonly number[] = [5, 10, 25, 50, 100, 250];

export function boostAmountPresets(): number[] {
  return BOOST_PRESETS_USD.filter((usd) =>
    (BOOST_AMOUNT_STEPS_USD as readonly number[]).includes(usd)
  ).map((usd) => usd * 100);
}

/** The rung the step opens on. Always a preset, for pledgeLogic's reason. */
export const OPENING_BOOST_AMOUNT_CENTS = 1_000;

export const BOOST_MIN_AMOUNT_CENTS = BOOST_MIN_USD * 100;
export const BOOST_MAX_AMOUNT_CENTS = BOOST_MAX_USD * 100;

export type BoostAmountReason = "ok" | "empty" | "below-min" | "above-max" | "not-whole";

export interface BoostAmountState {
  amountCents: number;
  valid: boolean;
  reason: BoostAmountReason;
  /** The reach line's figure, or 0 while there is no valid amount. */
  reachPeople: number;
}

/**
 * Whether an amount can be boosted, and why not.
 *
 * "not-whole" is boost's own reason: the API validates whole dollars (the
 * checkout line item is priced in whole dollars too), so a typed $12.50 is
 * refused with a sentence rather than rounded to a figure the fan did not
 * choose.
 */
export function boostAmountState(amountCents: number | null): BoostAmountState {
  const cents = amountCents ?? 0;
  const reason: BoostAmountReason =
    amountCents === null || amountCents <= 0
      ? "empty"
      : cents < BOOST_MIN_AMOUNT_CENTS
        ? "below-min"
        : cents > BOOST_MAX_AMOUNT_CENTS
          ? "above-max"
          : !isValidBoostAmountCents(cents)
            ? "not-whole"
            : "ok";
  return {
    amountCents: cents,
    valid: reason === "ok",
    reason,
    reachPeople: reason === "ok" ? estimateBoostReach(cents / 100) : 0,
  };
}

/* ── Copy ──────────────────────────────────────────────────────────── */

export const BOOST_TAKEOVER_COPY = {
  /* Boost step */
  amountTitle: "Boost this nomination",
  /*
   * The lead is one fixed sentence about what the money does, never a claim
   * about the board (pledgeLogic's P6-11 rule): the board's own figures render
   * in the social-proof line below, and only when the read has answered.
   */
  amountLead: "Your boost funds promoted posts and ads that put this nomination in front of more fans.",
  amountBoundsLabel: `Boosts run from ${formatPledgeMoney(BOOST_MIN_AMOUNT_CENTS)} to ${formatPledgeMoney(BOOST_MAX_AMOUNT_CENTS)}, in whole dollars.`,
  amountCustomLabel: "Custom amount",
  amountCustomFieldLabel: "Boost amount in dollars",
  amountEmpty: "Choose an amount to continue.",
  identityIncomplete: "Add your name and email to continue.",
  /* Charged today, in one sentence, where the fan is choosing the figure. */
  chargedToday: "Charged today. No platform fee: every dollar goes to promotion.",
  identityHeading: "Who is boosting",
  identityEmailNote: "Your Stripe receipt goes to this address.",
  publicToggleLabel: "Show my name publicly",
  publicToggleVoteNote: "The same choice sets how your vote is listed on this nomination.",
  /* A signed-in fan whose vote exists: nothing re-writes it (`useBackingVote`), so the choice is the
     boost's alone. Same line as the vote note, so the toggle's box keeps its height. */
  publicToggleVotedNote: "You have already voted. This choice applies to this boost only.",
  publicToggleLockedNote:
    "Your vote was recorded with this public-name choice. This boost will use the same choice.",
  /* The locked note when the vote was there before the boost (`useBackingVote.voteExisted`): nothing
     was written to it, and the checkout carries this choice as the boost's own name. About the voted
     note's length, so the toggle's box keeps its height after Back from pay. */
  publicToggleVotedLockedNote: "Your earlier vote is unchanged. This boost keeps this choice.",
  amountContinue: "Continue to payment",
  exitWithoutBoosting: "Back",
  votingBusy: "Recording your vote",
  votingFailed:
    "We could not record your vote, so nothing was boosted. Check your details and try again.",
  votingUnresolvable:
    "We could not match this pairing to a nomination, so nothing was boosted. Open the nomination page and vote there.",

  /* Pay step */
  payTitle: "Complete your boost.",
  payProcessor: "Payments are processed by Stripe.",
  payPreparing: "Preparing secure checkout.",
  payBack: "Back",
  /* The checkout could not be started. The server's sentence leads where it has one. */
  payRefusedBody:
    "Boosting is not available for this nomination right now. Voting, comments and sharing are unaffected.",
  payRefusedAction: "Rally support instead",
  payRetry: "Try again",

  /* Between Stripe's completion and the webhook */
  confirmingTitle: "Payment received.",
  confirmingBody: "Your boost is being recorded. Nothing else is needed from you.",
  confirmingAction: "Rally support meanwhile",

  /* Celebration */
  celebrationTitle: "Boost recorded.",
  celebrationAction: "Rally the others",

  /* Rally, after a boost that actually happened. Title lives in pledgeLogic's
     BOOST_RALLY_COPY (rallyCopyFor reads it there); the exit label is ours. */
  rallyTitle: BOOST_RALLY_COPY.title,
  rallyExit: "View nomination",
} as const;

/** Copy that interpolates a fact about THIS boost. */
export const BOOST_TAKEOVER_LINES = {
  /** The reach estimate, from the shared model. A figure, stated as an estimate. */
  reach: (people: string) => `Reaches about ${people} new people.`,
  /** The board, once the read has answered. */
  board: (totalLabel: string, boosters: number) =>
    `${totalLabel} from ${boosters} ${boosters === 1 ? "booster" : "boosters"} so far.`,
  /** The pay step's lead: the figure and the fact, in one line. */
  payLead: (amountLabel: string) =>
    `${amountLabel}, charged today. No platform fee: every dollar goes to promotion.`,
  boostingAs: (name: string, email: string) =>
    name.trim() ? `Boosting as ${name.trim()} (${email}).` : `Boosting as ${email}.`,
  celebrationLine: (amountLabel: string) =>
    `${amountLabel} now promoting this conversation. More fans will find it because of you.`,
  rallyLead: BOOST_RALLY_COPY.lead,
} as const;

/** The board line, or null while the totals are unknown — never a zero standing in. */
export function boostBoardLine(
  stats: { totalAmountCents: number; boostCount: number } | null
): string | null {
  if (!stats || stats.boostCount <= 0) return null;
  return BOOST_TAKEOVER_LINES.board(formatPledgeMoney(stats.totalAmountCents), stats.boostCount);
}

/**
 * Every fan-facing string this takeover renders, for the register net in
 * `lib/pledging/__tests__/copyRegister.test.ts`. Enumerated from the objects
 * so a new string is policed the moment it exists.
 */
export function boostTakeoverStrings(): Array<[string, string]> {
  const fixed = Object.entries(BOOST_TAKEOVER_COPY).map(
    ([key, value]) => [`boostTakeover.${key}`, value] as [string, string]
  );
  const lines: Array<[string, string]> = [
    ["boostTakeover.lines.reach", BOOST_TAKEOVER_LINES.reach("740")],
    ["boostTakeover.lines.board", `${BOOST_TAKEOVER_LINES.board("$25", 1)} ${BOOST_TAKEOVER_LINES.board("$250", 4)}`],
    ["boostTakeover.lines.payLead", BOOST_TAKEOVER_LINES.payLead("$25")],
    ["boostTakeover.lines.boostingAs", BOOST_TAKEOVER_LINES.boostingAs("Ada Lovelace", "ada@example.com")],
    ["boostTakeover.lines.boostingAsNoName", BOOST_TAKEOVER_LINES.boostingAs("", "ada@example.com")],
    ["boostTakeover.lines.celebrationLine", BOOST_TAKEOVER_LINES.celebrationLine("$25")],
    ["boostTakeover.lines.rallyLead", BOOST_TAKEOVER_LINES.rallyLead("$25")],
  ];
  return [...fixed, ...lines];
}
