import {
  PLEDGE_MAX_AMOUNT_CENTS,
  PLEDGE_MIN_AMOUNT_CENTS,
  computePledgeEarmarkCents,
  estimatePledgeFeeCents,
  formatCents,
  formatConsentDate,
  formatConsentMoney,
} from "@/lib/pledging/shared";
import {
  HOW_PLEDGING_WORKS,
  PLEDGE_CHARGE_CONDITION_SHORT,
  PLEDGE_CONSENT_CLAUSES,
  PLEDGE_CONSENT_SECTION_HEADERS,
} from "@/lib/pledging/copy";
/* Type-only, so this module stays runtime-pure: the derivation itself lives in
   `utils/userStorage`, and re-deriving "is this a real session" here would be a
   second answer to a question the auth layer already owns. */
import type { AuthLevel } from "@/utils/userStorage";

/**
 * The pledge takeover's pure decisions and its own copy.
 *
 * Everything here is a judgement about money or about what the step is allowed
 * to CLAIM, kept out of the components so it can be pinned without a payment
 * form. Three rules govern the file:
 *
 *  - Every figure comes from `lib/pledging/shared`. The fee is
 *    `estimatePledgeFeeCents` and the earmark is `computePledgeEarmarkCents`,
 *    never a local `total * rate`: the consent text and the DB CHECK use those
 *    helpers, and below $10 the 50c floor means a re-derived rate disagrees with
 *    both.
 *  - No date is named unless the server's pledge row carries it (S23). There is
 *    deliberately no reference to `PLEDGE_EXPIRY_WINDOW_DAYS` or
 *    `getPledgeExpiryWindowLabel` here: a client-side "now plus the window" is a
 *    guess, and the fan would be reading it beside a consent sentence that may
 *    state a different day.
 *  - The mechanism sentences are NOT written here. `HOW_PLEDGING_WORKS`, the
 *    agency, revocation and deductibility sentences and the consent clauses all
 *    come from `lib/pledging/copy.ts`, which is the one place pledging's
 *    mechanism is written down (D5). This module holds only the takeover's own
 *    headings, labels and refusals.
 */

/* ── Money ─────────────────────────────────────────────────────────── */

/**
 * The fallback ladder, used when the podcast configures none.
 *
 * `PhaseOnePledgeFlow`'s OWN default set, not a new one: the takeover replaces that
 * surface, and round 8 invented a third ladder on top of it. Three live flows
 * offering different amounts for the same pledge is how a fan finds a preset on one
 * screen that does not exist on another.
 *
 * `page_config.pledge_amounts` is unbounded on the way in, so a configured preset
 * outside the shared bounds is dropped rather than rendered as a button the server
 * refuses (the same filter `PhaseOnePledgeFlow` applies, for the same reason: an
 * out-of-range tile produced a disabled Continue with nothing explaining it).
 */
const DEFAULT_PLEDGE_PRESETS_CENTS = [500, 1_000, 2_500, 5_000, 10_000, 25_000];

export function pledgeAmountPresets(configured?: number[] | null): number[] {
  const source = configured && configured.length > 0 ? configured : DEFAULT_PLEDGE_PRESETS_CENTS;
  return source.filter(
    (cents) => cents >= PLEDGE_MIN_AMOUNT_CENTS && cents <= PLEDGE_MAX_AMOUNT_CENTS
  );
}

/** The rung the step opens on, when the show's ladder carries it. */
const OPENING_PLEDGE_AMOUNT_CENTS = 2_500;

/** The tile marked Suggested, and the amount the step opens on when the ladder carries it. */
export const PLEDGE_SUGGESTED_CENTS = OPENING_PLEDGE_AMOUNT_CENTS;

/**
 * The amount the step starts with, so the fan is choosing rather than starting.
 *
 * IT IS ALWAYS A PRESET. A default that is not on the ladder would leave the step with a
 * selected amount and no tile lit, which reads as a bug and hides what is about to be
 * pledged. So $10 when the ladder carries it, and the ladder's own first rung otherwise —
 * a show that configured its own presets did so on purpose, and this respects that
 * rather than forcing a figure it deliberately left out.
 */
export function openingPledgeAmountCents(configured?: number[] | null): number | null {
  const presets = pledgeAmountPresets(configured);
  if (presets.length === 0) return null;
  return presets.includes(OPENING_PLEDGE_AMOUNT_CENTS) ? OPENING_PLEDGE_AMOUNT_CENTS : presets[0];
}

/**
 * How often a pledge repeats.
 *
 * ONLY "once" IS BUILT. `monthly` exists as a declared option on the step and nothing
 * else: no schema column, no Stripe subscription, no renewal job. It is rendered
 * unavailable rather than merely absent because the shape of the choice is settled and
 * the fan should be able to see it coming — but a selectable option would let someone
 * ask for a recurring charge and receive a single one, which is the one kind of wrong
 * this feature cannot afford. See docs/features/pledging/architecture.md.
 */
export type PledgeCadence = "once" | "monthly";

/**
 * A typed dollar figure as cents, or null when it is not one.
 *
 * Tolerant of what a fan actually types (a leading "$", thousands separators)
 * and strict about the result: zero and negatives are not amounts, so they read
 * as "nothing entered" rather than as an invalid pledge.
 */
export function parsePledgeAmountInput(raw: string): number | null {
  /*
   * The sign is checked BEFORE the strip, which is not fussiness: stripping
   * everything but digits and a dot turns a typed "-5" into 5, so a fan who
   * typed a negative would silently be shown a $5 pledge. Its own test caught
   * that, and refusing is the honest reading of what they typed.
   */
  if (/-/.test(raw)) return null;
  const cleaned = raw.replace(/[^0-9.]/g, "");
  if (cleaned === "") return null;
  const dollars = Number.parseFloat(cleaned);
  if (!Number.isFinite(dollars) || dollars <= 0) return null;
  return Math.round(dollars * 100);
}

/**
 * Where an arrow key moves inside a radiogroup, or null when the key is not one of
 * its own.
 *
 * Extracted because the wrap-around is the part that gets written wrong: a
 * radiogroup's arrows move AND select, both directions wrap, and Home/End jump to
 * the ends. Pure, so it is checked without a keyboard.
 */
export function nextRadioIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  // Nothing selected yet: an arrow press starts at the first option rather than
  // computing from -1 and landing somewhere arbitrary.
  const from = current < 0 ? 0 : current;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return (from + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return (from - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

export type PledgeAmountReason = "ok" | "empty" | "below-min" | "above-max";

export interface PledgeAmountState {
  amountCents: number;
  valid: boolean;
  reason: PledgeAmountReason;
  feeCents: number;
  /** total - fee, or 0 while there is no earmark to name. */
  earmarkCents: number;
}

export function pledgeAmountState(amountCents: number | null): PledgeAmountState {
  const cents = amountCents ?? 0;
  const feeCents = estimatePledgeFeeCents(cents);
  /*
   * Guarded rather than called bare. The helper THROWS when the fee exceeds the
   * total, which is correct for a write path and wrong on every keystroke of the
   * custom-amount field: a transient 25c against the 50c fee floor would crash
   * the takeover. Below the floor there is no earmark to state.
   */
  const earmarkCents = cents >= feeCents ? computePledgeEarmarkCents(cents, feeCents) : 0;

  const reason: PledgeAmountReason =
    amountCents === null || amountCents <= 0
      ? "empty"
      : cents < PLEDGE_MIN_AMOUNT_CENTS
        ? "below-min"
        : cents > PLEDGE_MAX_AMOUNT_CENTS
          ? "above-max"
          : "ok";

  return { amountCents: cents, valid: reason === "ok", reason, feeCents, earmarkCents };
}

/**
 * Display money for this surface.
 *
 * `formatCents` trims a trailing zero ("$12.5"), which reads broken beside whole
 * dollars, and split totals land on odd cents often enough to matter. The same
 * padding `PhaseOnePledgeFlow` applies, restated because that copy is private to
 * a component this flow replaces rather than exported from the shared module.
 *
 * NOT for the consent preimage: `formatConsentMoney` is that one, and the
 * takeover renders the server's composed sentence rather than composing its own.
 */
export function formatPledgeMoney(cents: number): string {
  return cents % 100 === 0
    ? formatCents(cents)
    : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/* ── Who is pledging (AR-1) ────────────────────────────────────────── */

/**
 * The identity a fan types into the pledge step when we do not already hold one.
 *
 * AR-1 made pledging an INDEPENDENT path: a fan who has not voted is no longer
 * routed to a vote step first, they are asked for the three fields the vote form
 * asks for and the vote is created at submission. So this step now collects an
 * identity, and it has to collect it the way the nomination page's own form does.
 */
export interface PledgeIdentityFields {
  firstName: string;
  lastName: string;
  email: string;
}

export type PledgeIdentityIssue =
  | "first-name"
  | "last-name"
  | "email-missing"
  | "email-format"
  | "email-length";

export interface PledgeIdentityState {
  valid: boolean;
  /** In field order, so the form can render each field's own message. */
  issues: PledgeIdentityIssue[];
  /** Exactly what the two writes receive. Null while the fields are not valid. */
  value: PledgeIdentityFields | null;
}

/**
 * The email rule, COPIED VERBATIM from `NominationSignForm.validateField`.
 *
 * Copied rather than imported because that expression is a local inside a 1,200-line
 * component and exporting it means editing a file another track owns this phase. The
 * duplication is deliberate and narrow, and the suite asserts the two agree on the
 * cases that distinguish them, so a divergence is a failing test rather than two forms
 * disagreeing about whether an address is real.
 */
const EMAIL_PATTERN =
  /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

/** The same 254-character ceiling the vote form applies, for the same reason. */
const EMAIL_MAX_LENGTH = 254;

/**
 * Are these fields good enough to mint an identity and cast a vote with?
 *
 * The ORDER of the email checks is the vote form's too — empty, then format, then
 * length — because the messages differ and a fan who typed nothing should be told
 * that rather than told their address is invalid.
 *
 * THE LENGTH IS MEASURED ON THE RAW VALUE and the format on the trimmed one, which
 * is what `NominationSignForm` does. It looks like an oversight and is left alone on
 * purpose: matching it exactly means there is no address this form accepts and that
 * one refuses, which is the property that matters when the same person can reach
 * either.
 */
export function pledgeIdentityState(fields: PledgeIdentityFields): PledgeIdentityState {
  const firstName = fields.firstName.trim();
  const lastName = fields.lastName.trim();
  const email = fields.email.trim();

  const issues: PledgeIdentityIssue[] = [];
  if (firstName === "") issues.push("first-name");
  if (lastName === "") issues.push("last-name");
  if (email === "") issues.push("email-missing");
  else if (!EMAIL_PATTERN.test(email)) issues.push("email-format");
  else if (fields.email.length > EMAIL_MAX_LENGTH) issues.push("email-length");

  if (issues.length > 0) return { valid: false, issues, value: null };
  return {
    valid: true,
    issues,
    // Lowercased here because both writes want the same normalized address: the
    // signature is keyed on it and the pledge route resolves a profile by it, so a
    // capitalised retype must not become a second identity.
    value: { firstName, lastName, email: email.toLowerCase() },
  };
}

/**
 * The name a public vote is listed under, mirroring `NominationSignForm`'s own
 * convention: "Jane D." when the fan chose to be named, "Anonymous" when they did not.
 *
 * ONE TOGGLE GOVERNS BOTH WRITES (AR-1), so this derivation exists to keep the vote's
 * public listing and the pledge's `is_public` answering the same question. Two toggles
 * for one act would let the two writes disagree about the same person's choice.
 *
 * The initial is taken from the TRIMMED surname, which the original does not do: an
 * untrimmed " Doe" renders "Jane  ." there. A surname that trims to nothing yields the
 * first name alone rather than a dangling full stop.
 */
export function pledgeDisplayName(
  fields: Pick<PledgeIdentityFields, "firstName" | "lastName">,
  isPublic: boolean
): string {
  if (!isPublic) return "Anonymous";
  const first = fields.firstName.trim();
  const initial = fields.lastName.trim().charAt(0);
  return initial ? `${first} ${initial}.` : first;
}

/* ── The board the first step states (AR-3) ────────────────────────── */

/**
 * The nomination's live pledge total and backer count, or null.
 *
 * NULL IS THE POINT. The section's read (`useNominationPledgeData`) answers with a
 * zeroed `PledgeStats` before it has data and when it fails, and a zero reaching the
 * amount step's lead makes it say "Yours is the first pledge behind this conversation"
 * about a nomination that may have a full board. That was C2 in review round 1, fixed
 * by giving `amountLeadFor` a third state; this is the guard that keeps the third
 * state reachable now that a real read is wired to it.
 *
 * `ready` is the caller's own (podcast, nominee, enabled) precondition rather than
 * anything the hook exposes: a read that never ran also returns zeros, and that is the
 * case a settled-vs-unsettled check alone cannot see.
 */
export function takeoverPledgeStats(read: {
  ready: boolean;
  isLoading: boolean;
  isError: boolean;
  stats: { total_amount_cents: number; unique_backers: number };
}): { totalAmountCents: number; uniqueBackers: number } | null {
  if (!read.ready || read.isLoading || read.isError) return null;
  return {
    totalAmountCents: read.stats.total_amount_cents,
    uniqueBackers: read.stats.unique_backers,
  };
}

/* ── Does this fan still owe a vote? ───────────────────────────────── */

/**
 * "unknown" is a real answer and the most common one on first paint: the vote
 * read is keyed on (podcast, handle), so it is unavailable for an X-less nominee
 * and for a signed-out visitor.
 *
 * WHAT IT DECIDES CHANGED WITH AR-1, and the change is what makes "unknown" cheap.
 * It used to gate the RAIL — an unresolved read had to be treated as "voted" or
 * pledging became unreachable for the nominees P1 made representable. Now it only
 * decides whether the submission bothers to write a vote, and that write is
 * idempotent (an existing signature answers 409, which the chokepoint reports as
 * success), so "unknown" and "needs-vote" behave identically and neither can block.
 */
export type PledgeVoteGate = "unknown" | "voted" | "needs-vote";

/**
 * Will continuing from the pledge step create this fan's vote?
 *
 * Only a RESOLVED "voted" skips it. Everything else writes, because the write costs
 * one idempotent request and the alternative is a pledge keyed to a nomination the
 * fan never voted for, which the server's own gate refuses anyway.
 */
export function pledgeCastsVote(gate: PledgeVoteGate): boolean {
  return gate !== "voted";
}

/**
 * Latch the first resolved answer.
 *
 * The rail is derived from this, so revising it later would rearrange the
 * stepper under a fan who is already reading the beneficiary card. One extra
 * step is a smaller harm than a moving journey, and the server gate refuses
 * anyway if the read was wrong.
 */
export function resolvePledgeVoteGate(
  previous: PledgeVoteGate,
  read: PledgeVoteGate
): PledgeVoteGate {
  return previous === "unknown" ? read : previous;
}

/* ── Who has to prove an address, and who has already proved one ───── */

/**
 * Must the pledge step MINT an identity for this visitor?
 *
 * THE OTP EXISTS FOR ONE CASE and it is not "we would like a stronger session". A card
 * cannot be saved against an email nobody has proved, so an ANONYMOUS fan — no session at
 * all — types three fields and answers a six-digit code, and that code is what turns a
 * typed address into an account the money can be keyed to.
 *
 * IT DOES NOT EXIST FOR A FAN WHO IS ALREADY SIGNED IN. This used to read
 * `!userInfo?.supabase_user_id`, which asked a THIRD question — "is this session's
 * Supabase id mirrored into localStorage" — and answered it wrong for every real session
 * that carries the id somewhere else: a Dynamic/wallet deep login, and any Supabase
 * session whose id was never written back to `userInfo`. The visible consequence was a
 * signed-in fan, already voter #15 on the nomination they were pledging to, being emailed
 * a code to prove the address they were signed in with. That is a re-verification of
 * something the auth layer has already verified.
 *
 * So the question is the one `utils/userStorage` already answers: is there a session at
 * all. `AuthLevel` is its derivation — 'deep' for a Supabase or Dynamic user id, 'shallow'
 * for the email-only custom-JWT session a vote mints — and only 'none' is asked to verify.
 *
 * `isLoaded` is part of the answer rather than a caller's concern: an unread auth state is
 * not a signed-out one, and treating it as one would flash the fields at every returning
 * fan for as long as the read takes.
 */
export function pledgeNeedsIdentity(read: {
  isLoaded: boolean;
  authLevel: AuthLevel;
}): boolean {
  return !read.isLoaded || read.authLevel === "none";
}

/* ── Sentences ─────────────────────────────────────────────────────── */

/**
 * When the charge happens, from the ROW or not at all (S23).
 *
 * With a prepared intent the exact day is known and is stated through the
 * consent's own formatter, so this line and the hashed sentence beside it cannot
 * disagree by a timezone. Without one the honest statement is the window, and
 * the window is described rather than computed.
 */
/**
 * The terms the one-screen pledge shows BEFORE the press (2026-10-07, D6).
 *
 * There is no intent before "Pledge $X", so the server's consent sentence cannot be on
 * screen yet. This composes the same `PLEDGE_CONSENT_CLAUSES` strings, with the same fee
 * math and in the same order as `buildPledgeConsentText`, so what the fan reads is what
 * the server hashes, line for line, with one exception: the charge clause states the
 * window instead of a date. The date is the row's, minted at prepare, and the client
 * does not guess it (S23). The server's own sentence, date included, is what
 * `recordConsent` affirms. The suite compares this against `buildPledgeConsentText`
 * directly, so a reworded or reordered clause fails here before it reaches a fan.
 */
export function pledgeTermsPreview(input: {
  amountCents: number;
  beneficiaryName: string;
  beneficiaryEin?: string | null;
  isPublic: boolean;
}): { lead: string; groups: Array<{ heading: string; lines: string[] }> } {
  const c = PLEDGE_CONSENT_CLAUSES;
  const h = PLEDGE_CONSENT_SECTION_HEADERS;
  const feeCents = estimatePledgeFeeCents(input.amountCents);
  const earmarkCents = computePledgeEarmarkCents(input.amountCents, feeCents);
  return {
    lead: c.total(formatConsentMoney(input.amountCents)),
    groups: [
      {
        heading: h.whereItGoes,
        lines: [
          c.earmark(formatConsentMoney(earmarkCents), input.beneficiaryName),
          c.fee(formatConsentMoney(feeCents)),
          c.beneficiary(input.beneficiaryName, input.beneficiaryEin),
        ],
      },
      {
        heading: h.whenCharged,
        lines: [PLEDGE_CHARGE_CONDITION_SHORT, c.renewal(), c.revocation()],
      },
      {
        heading: h.whatDlogosIs,
        lines: [c.agency(), c.deductibility(), c.identity(input.isPublic, input.beneficiaryName)],
      },
    ],
  };
}

export function pledgeChargeSentence(expiresAt: string | null): string {
  return expiresAt
    ? `Charged only if the episode is published by ${formatConsentDate(expiresAt)}.`
    : PLEDGE_CHARGE_CONDITION_SHORT;
}

/**
 * The takeover's own strings. Every one of them is enumerated by
 * `pledgeTakeoverStrings` and held to the d7 register by this module's suite.
 */
export const PLEDGE_TAKEOVER_COPY = {
  /* Pledge step */
  /*
   * ONE TITLE, and it names the act rather than the fan's position on the board (P6 item
   * 11, verbatim). It used to fork on `isFirstBacker`, which put a claim about the board
   * ("Make the first pledge.") in the largest type on the screen — the one place a wrong
   * claim is least recoverable, and one the totals read can only answer sometimes. The
   * board still speaks, in the LEAD below, where `amountLeadFor` has a third state for
   * not knowing.
   */
  amountTitle: "Make a pledge to support this episode",
  amountLeadFirst: "Be the first backer for this conversation.",
  /*
   * The state that renders when the totals are NOT KNOWN, which is every render
   * until Track B's aggregate read is wired (and any render where it fails).
   *
   * It exists because the first-backer line was standing in for it: absent stats
   * read as "nobody has pledged", so the takeover told every fan on every
   * nomination that theirs was the first pledge. This sentence makes no claim
   * about the board at all.
   */
  amountLeadUnknown: "Choose an amount to back this nomination.",
  amountBoundsLabel: `Pledges run from ${formatPledgeMoney(PLEDGE_MIN_AMOUNT_CENTS)} to ${formatPledgeMoney(PLEDGE_MAX_AMOUNT_CENTS)}.`,
  amountCustomLabel: "Custom amount",
  /* The preset the step opens on (`PLEDGE_SUGGESTED_CENTS`), named on its tile. */
  amountSuggested: "Suggested",
  recentPledgesHide: "Hide recent pledges",
  /* The recent-pledges line when the board holds no public pledge: a fact about the public board only. */
  recentPledgesNone: "No public pledges yet.",
  amountCustomFieldLabel: "Pledge amount in dollars",
  amountEmpty: "Choose an amount to pledge.",
  /*
   * The identity fields validate on BLUR, so an untouched blank one shows no error of
   * its own. Without this the fan meets a dead Continue with nothing under it — the
   * amount note was the only one that spoke, and it has nothing to say once an amount
   * is chosen.
   */
  /*
   * `nothingChargedToday` ("Nothing is charged or held today.") is GONE (P6 items 20/25/28).
   * It rode under the charge line on both steps and restated half of it: a line that says
   * the charge is conditional on a future confirmation has already said nothing is charged
   * today. The fact itself is not lost — `HOW_PLEDGING_WORKS[0]` states it in the
   * disclosure, and the affirmation receipt states it again in writing.
   */
  receiptYouPledge: "You pledge",
  /*
   * "dLogos platform fee", never "dLogos fee" (P6 item 15). One term per concept (d7): the
   * consent clause, the receipts and `HOW_PLEDGING_WORKS` all call it the platform fee, and
   * this row was the last surface calling it something shorter.
   */
  receiptFee: "dLogos platform fee",
  /*
   * WHY THE FEE EXISTS, on the row that charges it (P6 item 15, copy verbatim).
   *
   * A figure with no reason beside it invites the reader to supply their own, and the one
   * they supply is rarely the true one. Stated as what the fee BUYS rather than as a rate,
   * for the same reason every other fee sentence in this feature is: the fee is
   * `max(50c, 5%)`, so a rate is false below $10 (O1, and the register suite bans the
   * percent sign outright).
   */
  receiptFeeTooltip:
    "This fee covers payment processing and keeps dLogos running so episodes like this can happen.",
  /*
   * The trigger's accessible name. An icon-only control needs one, and it names what the
   * control REVEALS rather than what it looks like, so a screen reader hears the same
   * subject the tooltip is about.
   */
  receiptFeeTooltipLabel: "About the dLogos platform fee",
  receiptEarmark: "Earmarked for",
  /* GoFundMe's inverse (2026-10-07 round): the box opts OUT, so public stays the default
     and checking it is the one act that changes it. `is_public` on the wire is unchanged. */
  publicToggleLabel: "Don't show my name",
  publicToggleTooltipLabel: "About showing your name",
  beneficiaryLabel: "Where it goes",
  beneficiaryByShow: "Chosen by the show",
  beneficiaryPickLabel: "Pick the cause your pledge goes to",
  /*
   * The chooser, not the scope. "Chosen for this nomination" told a fan WHERE the choice
   * applied while hiding WHO made it, so they could not tell whether the show endorsed the
   * charity or dLogos picked it. The page's own card says the same thing in the same words
   * (`nominationPledgeCopy`), because one act must not have two names.
   */
  beneficiaryByAdmin: "Chosen by dLogos",
  beneficiaryLoading: "Loading the beneficiary.",
  beneficiaryUnaffected:
    "Voting, comments and topics are unaffected. You can keep going without pledging.",
  /*
   * THE EMPTY CAUSE (no beneficiary resolves for the nomination: no assignment of its own, no
   * show default, no eligible global default). A pledge cannot be prepared without one (D4), so
   * the card says so in the cause's own place, after the read's sentence
   * (`NO_BENEFICIARY_MESSAGE`), and never names a recipient or a date.
   */
  beneficiaryNoneTitle: "No beneficiary yet",
  beneficiaryNoneReason: "Every pledge is earmarked for a named cause, and none is set for it.",
  beneficiaryRetry: "Try again",
  beneficiaryEin: "EIN",
  beneficiaryWebsite: "Website",
  /* The journey's Pledge step (C1): leaving it goes on to Shape, so it says so. */
  skipPledge: "Skip for now",
  /* The pledge button with no valid amount yet. With one, it is `LINES.pledgeButton`. */
  pledgeButtonEmpty: "Pledge",
  /*
   * "Back" (P6 item 27). It was "Continue without pledging", which read as a second
   * forward action next to the real one: two controls both offering to continue, one of
   * them quietly abandoning the step. The control's job is to leave, so it says so in the
   * word every other step on this surface uses for leaving.
   */
  exitWithoutPledging: "Back",

  /*
   * Who is pledging (AR-1).
   *
   * The block renders only when we do not already hold an identity, and the vote
   * sentence renders whenever continuing will create one — which are two different
   * conditions: a signed-in fan who has not voted types nothing and still has a vote
   * cast in their name, so they are told.
   */
  identityHeading: "Who is pledging",
  identityFirstNameLabel: "First name",
  identityLastNameLabel: "Last name",
  identityEmailLabel: "Email",
  identityFirstNameError: "Enter your first name.",
  identityLastNameError: "Enter your last name.",
  identityEmailMissingError: "Enter your email address.",
  identityEmailFormatError: "Enter a valid email address.",
  identityEmailLengthError: "That email address is too long.",
  identityEmailNote: "Your receipt and your pledge updates go to this address.",
  /*
   * VERIFICATION IS ITS OWN SCREEN NOW (P6 item 24), so its copy carries the whole moment
   * rather than captioning a field. The lead states WHAT WAS SENT and WHERE, because a fan
   * switching to their inbox needs to know which address to look under — "Enter the code
   * sent to" assumed they had already seen it arrive.
   */
  identityVerificationTitle: "Verify your email",
  identityVerificationLead: "We sent a 6-digit code to",
  identityVerificationBack: "Change email",
  /* Inline verification (2026-10-07, B3): the code is sent from beside the email. */
  sendCode: "Send code",
  sendingCode: "Sending code",
  identityVerificationRequired: "Verify your email before continuing.",
  /*
   * `castsVoteNote` IS GONE (P6 item 19). It read "Continuing also records your vote for
   * this nomination before your card is saved." — a sentence about internal ordering,
   * placed mid-form, that asked the fan to hold two writes in their head before they had
   * chosen an amount.
   *
   * THE VOTE IS STILL NOT A SURPRISE, and that is why removing this was safe rather than
   * merely asked for: `publicToggleVoteNote` below still tells the fan, at the toggle, that
   * the same choice sets how their vote is listed — which is the only consequence of the
   * vote they can act on. `castsVote` remains a prop of the step and still governs that
   * sentence; only the standalone note is gone.
   */
  /** The public-name choice governs BOTH writes, so it says so once, here. */
  publicToggleVoteNote: "The same choice sets how your vote is listed on this nomination.",
  /* The fan's vote exists already (signed in and voted, or the page's own vote continuing here): nothing writes it again. */
  publicToggleVotedNote: "Your vote is already in, so this sets how your pledge is listed.",
  /*
   * WHY THE TOGGLE LOCKS ONCE THE VOTE IS WRITTEN. The vote is written at Continue and
   * the pledge at Confirm. Payment review reuses that persisted choice; going back does
   * not silently perform a second vote mutation. Locking makes the two records agree and
   * states the reason instead of leaving a dead control unexplained.
   */
  publicToggleLockedNote:
    "Your vote was recorded with this public-name choice. This pledge will use the same choice.",
  votingBusy: "Recording your vote",
  /*
   * The fallback when the vote write failed WITHOUT a sentence of its own. The vote is
   * the identity the pledge is keyed to, so its failure stops the submission rather
   * than being carried past as a best-effort side effect.
   */
  votingFailed:
    "We could not record your vote, so nothing was pledged. Check your details and try again.",
  /*
   * The one vote failure a retry cannot fix, kept apart for that reason: the pairing
   * could not be resolved to a nomination, so telling the fan to try again would be
   * pointing them at the same wall.
   */
  votingUnresolvable:
    "We could not match this pairing to a nomination, so nothing was pledged. Open the nomination page and vote there.",

  /* The card fields and the press (one screen since 2026-10-07, D6) */
  payProcessor: "Payments are processed by Stripe.",
  payTerms: "View pledge terms and conditions",
  /* The terms name the amount and the cause, so with either missing the panel says which. */
  payTermsNeedAmount: "Choose an amount to read the terms for it.",
  payTermsNeedBeneficiary: "The terms name the cause a pledge is earmarked for, so they appear once this nomination has one.",
  termsFull: "Full terms",
  /*
   * `payPreparing` is GONE (A1). It was the grey line a fan read for the whole
   * prepare, and the designed waiting panel replaced it — its fact
   * ("Preparing the card form") is one of `PLEDGE_REGISTERING_LINES`. Keeping the
   * string would leave one more sentence about this moment for a future reader to
   * render somewhere and end up with two.
   */
  paySubmitting: "Confirming your pledge",

  /*
   * ── THE WAITING MOMENT (A1, 2026-08-19 founder round) ──
   *
   * Between the fan pressing Continue and the card form appearing sit two
   * sequential server calls: the vote write, then the prepare that mints the
   * SetupIntent and the consent sentence. `payPreparing` was the whole of what a
   * fan read through both of them, in a grey notice, and the founder's QA of the
   * direct-pledge path named that gap as the thing that feels broken.
   *
   * THE LINES ARE THE MECHANISM, IN ORDER, and each one is true of something that
   * is actually happening: the pledge is registered with Stripe, it is held
   * against this nomination, the card form is built. They rotate for the reader's
   * sake and NOT to imply progress — nothing here knows how long the server will
   * take, so nothing counts down or fills.
   */
  registeringTitle: "Registering your pledge.",
  /*
   * What a screen reader hears, ONCE. The rotating lines are decorative for that
   * reason: a live region that re-announces every two seconds talks over the
   * person it is meant to inform, so the announcement is one stable sentence and
   * the rotation is `aria-hidden`.
   */
  registeringAnnouncement: "Registering your pledge. This takes a moment.",

  /* Between the card and the webhook */
  confirmingTitle: "Your card is saved.",
  confirmingBody:
    "Your pledge will appear on your pledges page shortly. Nothing else is needed from you.",
  confirmingAction: "Rally support meanwhile",

  /*
   * A refused prepare, which while saving is off is the ordinary outcome.
   *
   * THERE IS NO TITLE HERE ON PURPOSE. It used to read "Pledging is paused." for
   * every refusal this branch can render, and the kill-switch is only one of them:
   * the server also refuses with the vote gate's sentence, with pledging closed for
   * this nomination, with a nominee it could not resolve. A fixed title contradicted
   * the server's own body directly underneath it. The server sentence leads, and
   * `refusedBody` is only the fallback for a refusal that arrived with no sentence
   * at all.
   */
  /*
   * RESTATED FOR A6 (2026-08-19 founder round), and the old sentence is the bug.
   *
   * It read "Pledging is not available for this nomination right now." — a claim
   * about the NOMINATION, made in exactly the case where nothing about the
   * nomination is known. This fallback is used ONLY when a refusal arrived with
   * no server sentence at all, which is to say a transport failure: a 500, a
   * dropped connection, a rate limit, a timeout. A healthy nomination reading as
   * closed after a back-and-forward is what the founder's QA found, and this
   * sentence is how it said so.
   *
   * The server's own refusals (the kill-switch, pledging closed here, a nominee
   * it could not resolve) all arrive WITH a sentence and lead as they always did.
   * What is left for this string is one honest statement: it did not start,
   * nothing was saved, and asking again is worth a try.
   */
  refusedBody:
    "We could not start this pledge. Nothing was saved. Your vote, comments and sharing are unaffected.",
  refusedAction: "Rally support instead",

  /*
   * THE VOTE-GATE COPY IS GONE, and its absence is the product change AR-1 made.
   *
   * `gateTitle` / `gateBody` said "A pledge backs a nomination you have voted for.
   * Cast your vote and the pledge step opens straight after it." — true of P5-R2,
   * false now. A fan who has not voted is no longer routed to a vote step: the pledge
   * step collects the three fields the vote needs and the vote is created at the
   * submission, so there is no gate left to explain.
   *
   * `castsVoteNote` replaced it and has since gone too (P6 item 19). What carries the
   * vote's only actionable consequence now is `publicToggleVoteNote`, at the toggle that
   * decides it — a statement about what is happening rather than a condition standing in
   * the way, which was the point of retiring the gate copy in the first place.
   */

  /*
   * Rally, after a pledge that actually happened.
   *
   * ANKIT'S OWN COPY, shipped verbatim (2026-08-19 founder round), which is why it
   * carries a contraction the rest of this module does not. The j545 precedent: his
   * sentences for these titles ship as given.
   */
  rallyTitle: "You're in. Now spread the message.",
  rallyExit: "View nomination",
  /*
   * The rally step reached from a pledge entry WITHOUT a pledge: the paused state's
   * own exit, the fan who left the amount step, a refusal. It is the path this phase
   * ships on, and it must make no claim about money.
   */
  rallyNoPledgeTitle: "Rally more voices.",
  rallyNoPledgeLead:
    "Every share puts this dialogue in front of the people who can make it happen.",

  /*
   * There is no generic commit-failure string either. Every refusal this flow can
   * render arrives WITH a sentence — the server\'s for a consent or prepare refusal,
   * Stripe\'s for a declined card, the hook\'s for an unverified read — and a generic
   * held here would only ever be a candidate to overwrite one of them. That is
   * precisely the masking bug PhaseOnePledgeFlow\'s `firstMeaningfulMessage` exists to
   * undo.
   */
} as const;

/**
 * The rally step's boost sentences (t123). Held HERE rather than in boostLogic
 * because `rallyCopyFor` above reads them and boostLogic imports this module —
 * a cycle otherwise. boostLogic re-exports them under its own names, and its
 * register enumeration hands them to the net.
 */
export const BOOST_RALLY_COPY = {
  title: "Boost live. Bring in the next fan.",
  lead: (amountLabel: string) => `${amountLabel} boosted. Bring in the next fan.`,
} as const;

/** Copy that interpolates a fact about THIS pledge. */
/**
 * The waiting moment's rotating lines (A1).
 *
 * Held OUTSIDE `PLEDGE_TAKEOVER_COPY` because that object is string-only by
 * contract: `pledgeTakeoverStrings` spreads its entries straight into the
 * register suite, which hands each value to a regex matcher. An array member
 * there is a runtime failure in a test that reads as unrelated. They are
 * enumerated individually instead, so every line is still policed.
 */
export const PLEDGE_REGISTERING_LINES: readonly string[] = Object.freeze([
  "Registering your pledge with Stripe.",
  "Holding it against this nomination.",
  "Preparing the card form. Nothing is charged today.",
]);

/** Copy that interpolates a fact about THIS pledge. */
export const PLEDGE_TAKEOVER_LINES = {
  amountLead: (totalLabel: string, backers: number) =>
    `${totalLabel} from ${backers} ${backers === 1 ? "backer" : "backers"} so far.`,
  /* The one press. Tracks the chosen amount. */
  pledgeButton: (amountLabel: string) => `Pledge ${amountLabel}`,
  releasedTo: (earmarkLabel: string, organizationName: string) =>
    `${organizationName} receives ${earmarkLabel} if the episode is published.`,
  rallyLead: (amountLabel: string) =>
    `${amountLabel} pledged. Invite another backer.`,
  /*
   * The one line the verification takeover keeps from the step it replaced. A checkpoint
   * that showed nothing of the choice behind it reads as a different screen; a fan should
   * be able to see that the amount they picked is still the amount waiting for them.
   */
  verifySummary: (amountLabel: string) => `Your ${amountLabel} pledge is waiting.`,
  /** The beneficiary card's caret, named for the cause it opens. */
  beneficiaryMore: (name: string) => `More about ${name}`,
  /** The rotating social line under the amounts: a real, public, recent backer. */
  recentPledge: (name: string, amountCents: number) => `${name} pledged ${formatPledgeMoney(amountCents)}`,
  /** The recap under Shape's pair chip after a pledge: the fan's own amount, then the cause it backs. */
  recapPledged: (amountCents: number) => `You pledged ${formatPledgeMoney(amountCents)}`,
  /*
   * WHO IS PLEDGING, for a fan the flow already knows.
   *
   * It replaces three fields and a code step for anyone with a session, so it has to carry
   * what those fields carried: WHICH identity the pledge and its vote are about to be keyed
   * to. The address is named in full rather than masked, because a fan signed in on a
   * shared machine, or under an old address, can only notice that from the address itself.
   */
  pledgingAs: (name: string, email: string) =>
    name.trim()
      ? `Pledging as ${name.trim()} (${email}).`
      : /* A session can carry an address and no name. Naming the address twice would read
           as a rendering fault, so the line states it once. */
        `Pledging as ${email}.`,
  /*
   * THE CONFIRMATION CONDITION, as a whole sentence about THIS pairing (P6 item 16).
   *
   * It was a fragment — "Demis Hassabis's episode on Dwarkesh Podcast is confirmed" — sat
   * in a receipt row under the label "Charged when", so the condition only read as a
   * condition if you read the label first. It now states the condition and its complement
   * in one breath, because the complement is the thing a fan is actually asking: what
   * happens if it never gets made.
   *
   * "if it doesn't happen" is safe against the charge-trigger rule and deliberately so:
   * the rule bans naming the TRIGGER as happening ("charged if the episode happens"), and
   * this names the trigger as CONFIRMED and only uses "happen" for the episode failing to
   * exist at all. The register suite's own guard is keyed on the affirmative phrasings.
   */
  chargedWhen: (guestName: string, showName: string) =>
    `Charged only if ${guestName}'s episode on ${showName} is published. If it doesn't happen, you pay nothing.`,
  /** The live region's announcement, which is copy a fan hears. */
  stepAnnouncement: (position: number, total: number, label: string) =>
    `Step ${position} of ${total}: ${label}`,
} as const;

/**
 * The pledge step's lead, keyed on WHAT IS KNOWN about the board.
 *
 * Three states, not two, and the missing one was the bug: absent totals read as
 * "nobody has pledged", so the takeover told every fan on every nomination that theirs
 * was the first pledge. Today nothing passes stats at all (the aggregates arrive with
 * Track B's RPC), so the unknown branch is the one that actually renders — and it
 * claims nothing about the board.
 *
 * Pure so the choice itself is pinned, not only the strings it chooses between.
 */
export function amountLeadFor(
  stats: { totalAmountCents: number; uniqueBackers: number } | null | undefined,
  money: (cents: number) => string = formatPledgeMoney
): { lead: string; claimsBoard: boolean } {
  if (!stats) return { lead: PLEDGE_TAKEOVER_COPY.amountLeadUnknown, claimsBoard: false };
  if (stats.uniqueBackers === 0) {
    return { lead: PLEDGE_TAKEOVER_COPY.amountLeadFirst, claimsBoard: true };
  }
  return {
    lead: PLEDGE_TAKEOVER_LINES.amountLead(money(stats.totalAmountCents), stats.uniqueBackers),
    claimsBoard: true,
  };
}

/**
 * What the rally step says, keyed on WHETHER A PLEDGE EXISTS rather than on how the
 * flow was entered.
 *
 * The bug this replaces: the variant was chosen from `flowEntry.kind`, so every
 * route out of a pledge entry that did NOT produce a pledge — the paused state's own
 * "Rally support instead", a fan who left the amount step, any refusal — still
 * rendered "You are in. Now bring others." over "$0 pledged." That is the path this
 * phase ships on, since saving is off.
 *
 * A pledge of zero is treated as no pledge: there is no such thing, and if one ever
 * appeared the honest reading is that the amount is not known.
 */
export function rallyCopyFor(
  variant: "after-vote" | "share" | "after-pledge" | "after-boost",
  pledge?: { amountCents: number } | null,
  /** The boost just made (t123), for the after-boost variant. Same rule as pledge. */
  boost?: { amountCents: number } | null
): { title: string; lead: string; claimsPledge: boolean; claimsBoost: boolean } {
  /*
   * Derived as a NUMBER rather than checked as a boolean, so the money claim cannot be
   * made without an amount to make it about. The first version read
   * `pledged && ... pledge!.amountCents`, and that non-null assertion was the whole
   * weakness: deleting the pledge check did not produce a wrong sentence, it produced a
   * crash. A zero is treated as no pledge, because there is no such thing.
   */
  const pledgedCents = variant === "after-pledge" ? pledge?.amountCents ?? 0 : 0;
  const boostedCents = variant === "after-boost" ? boost?.amountCents ?? 0 : 0;

  if (pledgedCents > 0) {
    return {
      title: PLEDGE_TAKEOVER_COPY.rallyTitle,
      lead: PLEDGE_TAKEOVER_LINES.rallyLead(formatPledgeMoney(pledgedCents)),
      claimsPledge: true,
      claimsBoost: false,
    };
  }

  /*
   * The boost twin (t123). Its copy lives in boostLogic; the decision lives
   * here so there is ONE function deciding what a rally step may claim.
   */
  if (boostedCents > 0) {
    return {
      title: BOOST_RALLY_COPY.title,
      lead: BOOST_RALLY_COPY.lead(formatPledgeMoney(boostedCents)),
      claimsPledge: false,
      claimsBoost: true,
    };
  }

  if (variant === "after-vote") {
    return {
      title: "Almost done! Take the next step. Share today.",
      lead: "You have voted. The next step is to share far and wide, so everyone sees this dialogue.",
      claimsPledge: false,
      claimsBoost: false,
    };
  }

  // "share", and any pledge or boost variant with nothing to show for it.
  return {
    title: PLEDGE_TAKEOVER_COPY.rallyNoPledgeTitle,
    lead: PLEDGE_TAKEOVER_COPY.rallyNoPledgeLead,
    claimsPledge: false,
    claimsBoost: false,
  };
}

/**
 * Every string this module renders, flattened, for the register suite.
 *
 * The interpolating lines are included with representative arguments: a rule
 * that only checked the static strings would let a violation ride in on a
 * template, which is the whole reason `copyRegister.test.ts` evaluates its
 * clauses rather than listing them.
 */
/**
 * THE PLEDGE STEP'S ROTATING TITLE AND SUBTEXT (2026-10-07 round, spec B5).
 *
 * Each pair states a mechanism the system really has: the card is saved, not charged; the
 * charge waits on the episode; the earmark goes to the named beneficiary. A pair whose
 * figure is unknown (or a board still at zero, which is not news) is left out rather than
 * rendered with a blank, so the step never claims a total it does not hold. The first pair
 * always renders and is what the server paints.
 */
/**
 * A backer's name as the recent-pledges line shows it: first name and the last name's
 * initial ("Emma S."). A single name stays whole, and the board's generic label for a backer
 * with no name passes through unchanged.
 */
export function shortBackerName(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return displayName.trim();
  if (displayName.trim() === "A backer" || parts.length === 1) return parts.join(" ");
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

/** A row of the nomination's public pledge board (`get_nomination_page_pledging`). */
export interface PledgeBoardRowLike {
  display_name: string | null;
  total_amount_cents: number | string;
  first_pledged_at: string;
}

const RECENT_PLEDGE_LIMIT = 8;

/** The board as the recent-pledges line wants it: newest first, short names, real amounts. */
export function recentPledgesFrom(rows: PledgeBoardRowLike[] | null | undefined): { name: string; amountCents: number }[] {
  return (rows ?? [])
    .map((row) => ({ at: row.first_pledged_at, name: shortBackerName(row.display_name ?? "A backer"), amountCents: Number(row.total_amount_cents ?? 0) }))
    .filter((row) => Number.isFinite(row.amountCents) && row.amountCents > 0)
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, RECENT_PLEDGE_LIMIT)
    .map(({ name, amountCents }) => ({ name, amountCents }));
}

export interface PledgeTitleInput {
  /** The board total, or null while unknown. */
  totalCents: number | null;
  backers: number | null;
  guestName: string;
  showName: string;
  beneficiaryName: string | null;
  /** The fan's chosen amount and its earmark, or null when no valid amount is chosen. */
  amountCents: number | null;
  earmarkCents: number | null;
}

export interface PledgeTitlePair {
  title: string;
  subtext: string;
}

export function pledgeTitlePairs(input: PledgeTitleInput): PledgeTitlePair[] {
  const lines = PLEDGE_TAKEOVER_LINES;
  const boardKnown = input.totalCents !== null && input.totalCents > 0 && input.backers !== null && input.backers > 0;
  const total = boardKnown ? formatPledgeMoney(input.totalCents as number) : null;
  // The mechanism sentences come from `lib/pledging/copy.ts` (this file's own rule); only the
  // headlines and the social line are the takeover's.
  const saved = HOW_PLEDGING_WORKS[0];

  const pairs: PledgeTitlePair[] = [
    {
      title: "Pledge now. Pay only if the episode is published.",
      subtext: total ? `${lines.amountLead(total, input.backers as number)} ${saved}` : saved,
    },
    {
      title: "Put real money behind this conversation.",
      subtext: lines.chargedWhen(input.guestName, input.showName),
    },
  ];
  if (input.beneficiaryName && input.amountCents && input.earmarkCents) {
    pairs.push({
      title: "Your pledge is released when the episode goes live.",
      subtext: lines.releasedTo(formatPledgeMoney(input.earmarkCents), input.beneficiaryName),
    });
  }
  pairs.push({ title: "Skin in the game, without the risk.", subtext: PLEDGE_CHARGE_CONDITION_SHORT });
  if (total) {
    pairs.push({ title: "Votes ask. Pledges commit.", subtext: `${total} is waiting on this episode. Add yours.` });
  }
  return pairs;
}

export function pledgeTakeoverStrings(): Array<[string, string]> {
  const lines = PLEDGE_TAKEOVER_LINES;
  return [
    ...Object.entries(PLEDGE_TAKEOVER_COPY).map(
      ([key, text]) => [`COPY.${key}`, text] as [string, string]
    ),
    ...pledgeTitlePairs({
      totalCents: 142_500,
      backers: 7,
      guestName: "Demis Hassabis",
      showName: "Dwarkesh Podcast",
      beneficiaryName: "Girls Who Code",
      amountCents: 2_500,
      earmarkCents: 2_375,
    }).flatMap((pair, i) => [
      [`titles.${i}.title`, pair.title] as [string, string],
      [`titles.${i}.subtext`, pair.subtext] as [string, string],
    ]),
    ["titles.0.subtextUnknownBoard", pledgeTitlePairs({ totalCents: null, backers: null, guestName: "A", showName: "B", beneficiaryName: null, amountCents: null, earmarkCents: null })[0].subtext],
    ["LINES.amountLead", lines.amountLead("$1,250", 12)],
    ["LINES.amountLeadSingle", lines.amountLead("$25", 1)],
    ["LINES.pledgeButton", lines.pledgeButton("$25")],
    ["LINES.releasedTo", lines.releasedTo("$23.75", "Girls Who Code")],
    ["LINES.rallyLead", lines.rallyLead("$25")],
    ["LINES.verifySummary", lines.verifySummary("$25")],
    ["LINES.recentPledge", lines.recentPledge("Emma S.", 25_000)],
    ["LINES.recapPledged", lines.recapPledged(2_500)],
    ["LINES.beneficiaryMore", lines.beneficiaryMore("Girls Who Code")],
    ["LINES.pledgingAs", lines.pledgingAs("Ankit Bhatia", "ankit@example.com")],
    ["LINES.pledgingAsNameless", lines.pledgingAs("", "ankit@example.com")],
    ["LINES.chargedWhen", lines.chargedWhen("Demis Hassabis", "Dwarkesh Podcast")],
    ["LINES.stepAnnouncement", lines.stepAnnouncement(1, 3, "Pledge")],
    // The waiting moment's rotating lines are an ARRAY on COPY, so the
    // `Object.entries` spread above hands them over as one joined value rather
    // than as sentences. Enumerated individually here so each is held to the
    // register on its own.
    ...PLEDGE_REGISTERING_LINES.map(
      (text, i) => [`registeringLines.${i}`, text] as [string, string]
    ),
    ["chargeSentence.withDate", pledgeChargeSentence("2026-11-04T00:00:00.000Z")],
    ["chargeSentence.withoutDate", pledgeChargeSentence(null)],
    // Every rally branch, so the no-pledge copy is held to the register too.
    ["rally.afterPledge.title", rallyCopyFor("after-pledge", { amountCents: 2_500 }).title],
    ["rally.afterPledge.lead", rallyCopyFor("after-pledge", { amountCents: 2_500 }).lead],
    ["rally.noPledge.title", rallyCopyFor("after-pledge", null).title],
    ["rally.noPledge.lead", rallyCopyFor("after-pledge", null).lead],
    ["rally.share.title", rallyCopyFor("share", null).title],
    ["rally.share.lead", rallyCopyFor("share", null).lead],
    // The after-vote pair moved into this module with rallyCopyFor, so it is enumerated
    // rather than quietly exempt. See EXCLAMATION_EXEMPT below for the one rule it does
    // not pass and why.
    ["rally.afterVote.title", rallyCopyFor("after-vote", null).title],
    ["rally.afterVote.lead", rallyCopyFor("after-vote", null).lead],
  ];
}

/**
 * The ONE string in this module that carries an exclamation mark, and the exemption names
 * THE SENTENCE rather than the slot it sits in.
 *
 * "Almost done! Take the next step. Share today." is ANKIT'S OWN COPY, shipped verbatim on
 * his instruction (the j545 precedent: his copy for these titles carries exclamation marks,
 * which docs/german-copy.md bans, and it shipped as given). It moved into this file with
 * `rallyCopyFor` in review round 1 — it was not authored here — so the honest arrangement is
 * to enumerate it and name the exemption, not to hide it from the rule.
 *
 * KEYED ON THE EXACT STRING, not on its label, which is the difference between an exemption
 * and a hole: a label-keyed list would let any future rewrite of that title smuggle a new
 * exclamation through under the same exempt name. Rewrite the sentence and the rule applies
 * to it again, which is correct — the exemption belongs to Ankit's sentence, not to the
 * position in the flow.
 */
export const RALLY_EXCLAMATION_EXEMPT: readonly string[] = Object.freeze([
  "Almost done! Take the next step. Share today.",
]);

/* ── The press's progress list ───────────────────────────────────── */

/**
 * The parts of one pledge press, in the order the island runs them. Each phase starts when the
 * call before it resolved, so every tick under the button is a real event, never a timer:
 * `card` is `elements.submit()`, `vote` is the vote this pledge is keyed to (only when the press
 * casts it), `save` is prepare + consent + Stripe saving the card (it ends when `confirmSetup`
 * resolves without an error), `confirm` is the wait for the provider's verdict (the poll in
 * `usePledgeCommit`).
 */
export type PledgePressPhase = "card" | "vote" | "save" | "confirm";

export const PLEDGE_PRESS_PHASES: readonly PledgePressPhase[] = ["card", "vote", "save", "confirm"];

export const PLEDGE_PROGRESS_COPY: Record<PledgePressPhase, { active: string; done: string }> = {
  card: { active: "Checking your card", done: "Card checked" },
  vote: { active: "Recording your vote", done: "Vote recorded" },
  save: { active: "Saving your pledge", done: "Pledge saved" },
  confirm: { active: "Waiting for confirmation", done: "Pledge confirmed" },
};

export type PledgeProgressState = "pending" | "active" | "done";

export interface PledgeProgressLine {
  phase: PledgePressPhase;
  state: PledgeProgressState;
  label: string;
}

/**
 * The lines for a press at `phase`. Lines before it are done, it is active, the rest wait. The
 * vote line is left out when the press does not cast a vote. Null `phase`: no press, no list.
 */
export function pledgeProgressLines(phase: PledgePressPhase | null, castsVote: boolean): PledgeProgressLine[] {
  if (!phase) return [];
  const phases = PLEDGE_PRESS_PHASES.filter((p) => castsVote || p !== "vote");
  const at = phases.indexOf(phase);
  return phases.map((p, i) => {
    const state: PledgeProgressState = i < at ? "done" : i === at ? "active" : "pending";
    return { phase: p, state, label: state === "done" ? PLEDGE_PROGRESS_COPY[p].done : PLEDGE_PROGRESS_COPY[p].active };
  });
}
