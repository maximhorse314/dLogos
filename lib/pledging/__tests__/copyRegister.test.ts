import {
  HOW_PLEDGING_WORKS,
  PLEDGE_AGENCY_SENTENCE,
  PLEDGE_CHARGE_CONDITION_SENTENCE,
  PLEDGE_CHARGE_CONDITION_SHORT,
  PLEDGE_CHARGE_CONDITION_QUALIFIER,
  PLEDGE_QUALIFIER_MAX_CHARS,
  PLEDGE_BREAKDOWN_SENTENCE,
  PLEDGE_CONSENT_CLAUSES,
  PLEDGE_DECLINE_GRACE_DAYS,
  PLEDGE_NOTHING_CHARGED_SENTENCE,
  PLEDGE_NOTHING_CHARGED_UNTIL_SENTENCE,
  PLEDGE_NOT_DEDUCTIBLE_SENTENCE,
  PLEDGE_RECEIPT_COPY,
  PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS,
  PLEDGE_REVOCATION_SENTENCE,
  isPledgeRenewalReminderOffset,
  pledgeRenewalReminderOffsetLabel,
} from "@/lib/pledging/copy";
import { PLEDGE_EXPIRY_WINDOW_DAYS } from "@/lib/pledging/shared";
import { collectPledgeSurfaceCopy } from "@/components/pledges/pledgeSurfaceCopy";
import { collectNominationPledgeCopy } from "@/components/nomination/nominationPledgeCopy";
import { collectPledgeDiscoveryCopy } from "@/lib/pledging/discoveryCopy";
import { backerCardStrings } from "@/lib/share-templates/boost/draw-backer-card";
import { pledgeCardStrings } from "@/lib/share-templates/pledge/pledgeCopy";
import {
  RALLY_EXCLAMATION_EXEMPT,
  pledgeTakeoverStrings,
} from "@/prototypes/nominate/components/pledgeLogic";
import { boostTakeoverStrings } from "@/prototypes/nominate/components/boostLogic";

/**
 * The copy source is the one place pledging's mechanism is written down, and every
 * surface (tooltip, consent text, terms, privacy, P3 emails) imports from it. So the
 * register rules live HERE rather than being re-checked per surface: a violation
 * introduced in one sentence would otherwise have to be caught on every page that
 * renders it.
 *
 * Rules are d7 (docs/german-copy.md) plus two that are specific to money and to the
 * legal analysis this text carries:
 *
 *  - No percent sign anywhere (O1). Below $10 the real fee rate exceeds 5% because of
 *    the 50c floor, so a flat "5%" is a false statement about small pledges. Every fee
 *    is stated as the computed dollar figure.
 *  - No AFFIRMATIVE deductibility claim. dLogos is the agent, not the recipient of record,
 *    so it is in no position to say what a backer may deduct. The rule is not silence:
 *    F5 adds an explicit DENIAL to the consent text, so the guard requires every sentence
 *    that raises deductibility to be a denial. See the test for why it keys on the whole
 *    "deduct" family rather than one spelling.
 */

/**
 * Sentences that RAISE deductibility, in any of its spellings: deductible, deductibility,
 * deduction. Excludes "deducted", which describes the fee coming out of the pledge and says
 * nothing about anyone's taxes.
 */
const DEDUCTIBILITY_PATTERN = /[^.]*deduct(?:ib|ion|able)[^.]*\.?/gi;

function sentencesRaisingDeductibility(text: string): string[] {
  return text.match(DEDUCTIBILITY_PATTERN) ?? [];
}

/**
 * THE CHARGE TRIGGER IS "PUBLISHED", and this guard bans both of the words it has been
 * written as instead.
 *
 * "HAPPENS" was banned first, and the reason is unchanged: an episode can happen with
 * nothing published and nothing charged, so it is vaguer than the mechanism. Not the word
 * itself: `(?! again)` keeps the retry sentence that four pledge routes actually send.
 *
 * "CONFIRMED" joins it on the founder's 2026-08-19 ruling. This module used to REQUIRE that
 * word, and the argument it made was about internal precision rather than about the reader:
 * episode confirmation is an admin record a fan cannot observe, so the one condition their
 * money turns on was stated in a term only dLogos could evaluate. The ruling is a correction,
 * not a synonym swap, which is why the guard is a guard and not a rename.
 *
 * SCOPED TO THE TRIGGER, NOT TO THE WORD, exactly as the happens family is. A fan confirming
 * their OWN TERMS is a different act by a different party and stays legal copy: "Confirm these
 * terms", "Pledge confirmation", "before you confirm", "needs confirming again". The
 * distinction the patterns encode is the SUBJECT -- an episode being confirmed, or a bare
 * "if confirmed" whose only possible subject here is the episode.
 */
const CHARGE_TRIGGER_PATTERNS = {
  episodeHappens: /\bepisode happens\b/i,
  conditionalHappens: /\b(?:only )?if (?:it|this|the episode) happens\b(?! again)/i,
  unlessHappens: /\bunless (?:it|this|the episode) happens\b(?! again)/i,
  /** "if confirmed", "if it is confirmed", "if the episode is confirmed". */
  ifConfirmed: /\bif\s+(?:\w+\s+){0,3}confirmed\b/i,
  /** "until it is confirmed", "until the episode is confirmed". */
  untilConfirmed: /\buntil\s+(?:\w+\s+){0,3}confirmed\b/i,
} as const;

/**
 * The sentence-level half: an episode and a confirmation in one sentence is the trigger
 * being named the old way, whichever order they come in ("the episode is confirmed",
 * "without the episode being confirmed", "confirmed, which is the condition the episode
 * named"). A pattern list keyed on word order kept missing one of those three, so the
 * co-occurrence is the rule and the patterns above only cover the episode-less forms.
 */
function namesEpisodeConfirmation(text: string): boolean {
  return text
    .split(/(?<=[.!?])\s+/)
    .some((sentence) => /\bepisodes?\b/i.test(sentence) && /\bconfirm/i.test(sentence));
}

function namesTheTriggerWrongly(text: string): boolean {
  return (
    Object.values(CHARGE_TRIGGER_PATTERNS).some((pattern) => pattern.test(text)) ||
    namesEpisodeConfirmation(text)
  );
}

/**
 * F6. ONE NET, and this is where it widened.
 *
 * `copy.ts` is pledging's mechanism, and its register was policed here. P5's Track C then added
 * sentences on three surfaces — what state a pledge is in, what a fan can do about it, what a card form
 * does — and they grew three REDUCED nets beside this one, each with a different rule set: no
 * deductibility guard, no filler-adverb guard, no hype guard. Three nets with three rule sets is not a
 * net.
 *
 * Those sentences now live as data in `components/pledges/pledgeSurfaceCopy.ts` (Track C) and
 * `components/nomination/nominationPledgeCopy.ts` (Track B), and both are spread into `allCopy()`
 * below, so the rules in THIS file are the only register rules pledging has.
 *
 * WHAT IS ACTUALLY GUARANTEED, stated narrowly because the broad version is false: the copy
 * modules own every STATE LABEL, ACTION LABEL and MECHANISM SENTENCE those surfaces render, and
 * the components IMPORT them rather than transcribing them, so a label cannot drift out of the
 * net. It is NOT true that the components carry no strings of their own -- a dashboard blurb,
 * four revoke toasts and three strings in `pages/pledges/[id]/complete.tsx` are still inline and
 * therefore still unpoliced. Bringing them in is worth doing; claiming they are already in is
 * worse than leaving them out, because it tells the next reader the net is wider than it is.
 */

/** Every string the module exports, flattened, with a label for the failure message. */
function allCopy(): Array<[string, string]> {
  const clauses = PLEDGE_CONSENT_CLAUSES;
  const orgName = "Girls Who Code";

  return [
    // P5 Track C's surface sentences, policed by the same rules as the mechanism copy (F6).
    ...collectPledgeSurfaceCopy(),
    // P5 Track B's embedded surfaces: the Pledges section, the rail card, and the two
    // refusals whose userMessage a fan reads verbatim.
    ...collectNominationPledgeCopy(),
    // P6a's passive display surfaces: the discovery chip, the leaderboard row total,
    // and the show- and speaker-level aggregates. A third data module, deliberately
    // NOT a third net -- F6's ruling is about nets, and these strings belong to
    // neither the mechanism nor the nomination page.
    ...collectPledgeDiscoveryCopy(),
    /**
     * The pledge/boost SHARE CARD's own words (P6a U12).
     *
     * `backerCardStrings()` has existed since P5 with a docblock saying it is
     * "for the register suite" -- and NOTHING COLLECTED IT. That is the
     * transcription problem in its purest form: an enumeration written for a net
     * it was never wired into. Wired now, because the copy on a share card is
     * read by strangers out of context and cannot be edited once posted, which
     * is the one place a register slip is least recoverable.
     */
    ...backerCardStrings(),
    // The three pledge templates of the rally deck (2026-10-07): the same net.
    ...pledgeCardStrings(),
    // The live nominate takeover. This used to carry a reduced copy of the register in
    // its own suite; one net means these strings now pass through every rule here.
    ...pledgeTakeoverStrings(),
    // The boost takeover (t123): a second money flow, the SAME net.
    ...boostTakeoverStrings(),
    ["PLEDGE_CHARGE_CONDITION_SENTENCE", PLEDGE_CHARGE_CONDITION_SENTENCE],
    ["PLEDGE_CHARGE_CONDITION_SHORT", PLEDGE_CHARGE_CONDITION_SHORT],
    ["PLEDGE_CHARGE_CONDITION_QUALIFIER", PLEDGE_CHARGE_CONDITION_QUALIFIER],
    ...HOW_PLEDGING_WORKS.map((line, i) => [`HOW_PLEDGING_WORKS[${i}]`, line] as [string, string]),
    ["PLEDGE_AGENCY_SENTENCE", PLEDGE_AGENCY_SENTENCE],
    ["PLEDGE_REVOCATION_SENTENCE", PLEDGE_REVOCATION_SENTENCE],
    ["PLEDGE_NOT_DEDUCTIBLE_SENTENCE", PLEDGE_NOT_DEDUCTIBLE_SENTENCE],
    ["PLEDGE_NOTHING_CHARGED_UNTIL_SENTENCE", PLEDGE_NOTHING_CHARGED_UNTIL_SENTENCE],
    ["clauses.total", clauses.total("$25")],
    ["clauses.earmark", clauses.earmark("$23.75", orgName)],
    ["clauses.fee", clauses.fee("$1.25")],
    ["clauses.beneficiary", clauses.beneficiary(orgName, "12-3456789")],
    ["clauses.beneficiaryNoEin", clauses.beneficiary(orgName, null)],
    ["clauses.charge", clauses.charge("Nov 4, 2026")],
    ["clauses.renewal", clauses.renewal()],
    ["clauses.revocation", clauses.revocation()],
    ["clauses.agency", clauses.agency()],
    ["clauses.deductibility", clauses.deductibility()],
    ["clauses.identityPublic", clauses.identity(true, orgName)],
    ["clauses.identityPrivate", clauses.identity(false, orgName)],
    // P3 receipts. Enumerated here rather than checked at the renderer, which is the whole
    // reason the receipt copy lives in `copy.ts`: the register rules are applied once, at
    // the source, instead of being re-checked on every surface that renders them.
    ["receipt.affirmed.subject", PLEDGE_RECEIPT_COPY.affirmed.subject("$25.00", "The Daily")],
    ["receipt.affirmed.headline", PLEDGE_RECEIPT_COPY.affirmed.headline()],
    ["receipt.affirmed.opening", PLEDGE_RECEIPT_COPY.affirmed.opening("$25.00", "The Daily", "Ada")],
    [
      "receipt.affirmed.openingNoNominee",
      PLEDGE_RECEIPT_COPY.affirmed.opening("$25.00", "The Daily", null),
    ],
    ["receipt.affirmed.breakdown", PLEDGE_RECEIPT_COPY.affirmed.breakdown("$23.75", "$1.25", orgName)],
    ["receipt.affirmed.notChargedYet", PLEDGE_RECEIPT_COPY.affirmed.notChargedYet()],
    ["receipt.affirmed.manage", PLEDGE_RECEIPT_COPY.affirmed.manage()],
    ["receipt.revoked.subject", PLEDGE_RECEIPT_COPY.revoked.subject("The Daily")],
    ["receipt.revoked.headline", PLEDGE_RECEIPT_COPY.revoked.headline()],
    [
      "receipt.revoked.opening",
      PLEDGE_RECEIPT_COPY.revoked.opening("$25.00", "The Daily", "Aug 12, 2026"),
    ],
    ["receipt.revoked.consequence", PLEDGE_RECEIPT_COPY.revoked.consequence("$23.75", orgName)],
    ["receipt.revoked.noFurtherCharge", PLEDGE_RECEIPT_COPY.revoked.noFurtherCharge()],
    ["receipt.revoked.startAgain", PLEDGE_RECEIPT_COPY.revoked.startAgain()],
    ["receipt.contact", PLEDGE_RECEIPT_COPY.contact()],
    // P4's six documents. Enumerated for the same reason the P3 receipts are: the register
    // rules are applied ONCE, at the source, and a sentence that is not in this list is
    // outside the net no matter how many surfaces render it.
    ...p4Copy(),
  ];
}

/** The six P4 documents' sentences, flattened. Split out only to keep `allCopy` readable. */
function p4Copy(): Array<[string, string]> {
  const c = PLEDGE_RECEIPT_COPY;
  const org = "Girls Who Code";
  const date = "Nov 4, 2026";

  return [
    ["reminder.subject", c.renewalReminder.subject("The Daily", date)],
    ["reminder.headline", c.renewalReminder.headline()],
    ["reminder.opening", c.renewalReminder.opening("$25.00", "The Daily", date)],
    ["reminder.notChargedYet", c.renewalReminder.notChargedYet()],
    ["reminder.ifNotPublished", c.renewalReminder.ifNotPublished(date)],
    ["reminder.renewOffer", c.renewalReminder.renewOffer()],
    ["reminder.revokeOffer", c.renewalReminder.revokeOffer()],

    ["expired.subject", c.expired.subject("The Daily")],
    ["expired.headline", c.expired.headline()],
    ["expired.opening", c.expired.opening("$25.00", "The Daily", date)],
    ["expired.consequence", c.expired.consequence("$23.75", org)],
    ["expired.noFurtherCharge", c.expired.noFurtherCharge()],
    ["expired.startAgain", c.expired.startAgain()],

    ["preCharge.subject", c.preChargeNotice.subject("The Daily")],
    ["preCharge.headline", c.preChargeNotice.headline()],
    ["preCharge.opening", c.preChargeNotice.opening("The Daily", "Ada")],
    ["preCharge.openingNoNominee", c.preChargeNotice.opening("The Daily", null)],
    ["preCharge.authorizes", c.preChargeNotice.authorizes("$25.00")],
    ["preCharge.breakdown", c.preChargeNotice.breakdown("$23.75", "$1.25", org)],
    ["preCharge.receiptToCome", c.preChargeNotice.receiptToCome()],

    ["charged.subject", c.chargeSucceeded.subject("$25.00", "The Daily")],
    ["charged.headline", c.chargeSucceeded.headline()],
    ["charged.opening", c.chargeSucceeded.opening("$25.00", "The Daily", date)],
    ["charged.breakdown", c.chargeSucceeded.breakdown("$23.75", "$1.25", org)],
    ["charged.release", c.chargeSucceeded.release("$23.75", org)],
    ["charged.keepThis", c.chargeSucceeded.keepThis()],

    ["failed.subject", c.chargeFailed.subject("The Daily")],
    ["failed.headline", c.chargeFailed.headline()],
    ["failed.opening", c.chargeFailed.opening("$25.00", "The Daily", date)],
    ["failed.nothingTaken", c.chargeFailed.nothingTaken()],
    ["failed.cure", c.chargeFailed.cure(date)],
    ["failed.ifNotCured", c.chargeFailed.ifNotCured(date)],

    ["closed.subject", c.pledgingClosed.subject("The Daily")],
    ["closed.headline", c.pledgingClosed.headline()],
    ["closed.opening", c.pledgingClosed.opening("The Daily", "Ada")],
    ["closed.openingNoNominee", c.pledgingClosed.opening("The Daily", null)],
    ["closed.revoked", c.pledgingClosed.revoked("$25.00")],
    ["closed.consequence", c.pledgingClosed.consequence("$23.75", org)],
    ["closed.reason", c.pledgingClosed.reason("The nomination was withdrawn.")],
    ["closed.noFurtherCharge", c.pledgingClosed.noFurtherCharge()],
  ];
}

describe("pledging copy register (d7)", () => {
  it.each(allCopy())("%s carries no em dash", (_label, text) => {
    expect(text).not.toMatch(/—/);
  });

  it.each(allCopy())("%s carries no exclamation mark", (_label, text) => {
    if (RALLY_EXCLAMATION_EXEMPT.includes(text)) {
      expect(text).toMatch(/!/);
      return;
    }
    expect(text).not.toMatch(/!/);
  });

  // One term per concept: money is "pledged", never "raised"; the earmarked portion is
  // "released to" a charity, never "donated by us".
  it.each(allCopy())("%s avoids the banned vocabulary", (_label, text) => {
    expect(text).not.toMatch(/\braise[ds]?\b/i);
    expect(text).not.toMatch(/\bwe donate\b/i);
    expect(text).not.toMatch(/\bescrow/i);
  });

  /**
   * The rule is NO AFFIRMATIVE DEDUCTIBILITY CLAIM, not silence on the subject. F5 adds an
   * explicit denial, so a blanket ban on the word would forbid the very sentence counsel's
   * phase-1 posture asks for. Every sentence that raises deductibility must therefore be a
   * denial, which is the property that actually matters: dLogos is the agent, not the
   * recipient of record, and cannot tell anyone what they may deduct.
   *
   * KEYED ON THE WHOLE FAMILY, not one spelling. An earlier version scanned for "deductib",
   * which the NOUN forms do not contain, so "You can claim a charitable deduction" and
   * "This counts as a tax deduction" both slipped through a guard that was meant to be
   * stricter than the two flat regexes it replaced.
   *
   * `deducted` is deliberately NOT matched. The platform fee IS deducted from the pledge
   * (D3), so "the fee is deducted" is legitimate copy this feature needs; it is a statement
   * about our arithmetic, not about anyone's taxes. `DEDUCTIBILITY_PATTERN` is exported to
   * the self-test below so the guard's own boundaries are asserted rather than assumed.
   */
  it.each(allCopy())("%s makes no affirmative deductibility claim", (_label, text) => {
    for (const sentence of sentencesRaisingDeductibility(text)) {
      expect(sentence).toMatch(/\bnot\b/i);
    }
    expect(text).not.toMatch(/write[- ]?off/i);
    // Claims that would survive a "not" elsewhere in the same sentence.
    expect(text).not.toMatch(/\bis tax-deductible\b/i);
    expect(text).not.toMatch(/\bclaim (it|this|them|these) on your taxes\b/i);
  });

  // A percent would either restate the fee as a rate (false below $10) or invite one.
  it.each(allCopy())("%s states no percentage", (_label, text) => {
    expect(text).not.toMatch(/%/);
    expect(text).not.toMatch(/\bpercent\b/i);
  });

  /**
   * ONE TERM FOR THE CHARGE TRIGGER, and since 2026-08-19 it is "published".
   *
   * Two words are banned and they were banned for different reasons. "Happens" was always
   * vaguer than the mechanism (P5's first draft of the section, the rail card and the section
   * manifest each wrote "only if the episode happens", three surfaces drifting the same way).
   * "Confirmed" was this module's OWN prescribed term until the founder overruled it: episode
   * confirmation is an internal admin record, so a fan was being told their money turned on an
   * event they had no way to observe.
   *
   * Scoped to the trigger, not to the word, in both families. "What happens now" in a
   * disclosure, "if it happens again" in a retry error, and every sentence about the FAN
   * confirming their own terms are all fine, and none is a claim about when money moves.
   *
   * THAT SECOND EXEMPTION WAS DESCRIBED BUT NOT IMPLEMENTED, and the phrase is not hypothetical:
   * `\bhappens\b` ends at the space before "again", so `if it happens again` tripped the guard,
   * and seven shipped `userMessage` strings across four pledge routes end exactly that way. None
   * is in the net today, so nothing was failing -- but the first one brought in would have failed
   * on correct copy, and a guard that fires on correct copy is a guard somebody deletes. The
   * lookahead below is what the comment always claimed, and the boundaries are now asserted in
   * their own describe block rather than described here.
   */
  it.each(allCopy())("%s names the charge trigger 'published'", (_label, text) => {
    expect(namesTheTriggerWrongly(text)).toBe(false);
  });

  it.each(allCopy())("%s uses no hype adjective or filler adverb", (_label, text) => {
    expect(text).not.toMatch(/\b(seamless|amazing|powerful|incredible|effortless)\b/i);
    expect(text).not.toMatch(/\b(simply|just|easily)\b/i);
  });

  it.each(allCopy())("%s offers no amount-gated unlock", (_label, text) => {
    expect(text).not.toMatch(/\bunlock/i);
    expect(text).not.toMatch(/\bpadlock/i);
    expect(text).not.toMatch(/\blocked\b/i);
  });

  /**
   * SCOPED TO THE PROMISE, NOT TO THE WORD -- the same move the charge-trigger guard above
   * makes for "happens".
   *
   * What P5-R5 threw out was a LADDER WHOSE RUNGS PROMISED CONDUCT: press pushes, booking
   * effort, tiers nobody had agreed to perform. The blanket `/milestone/i` was a proxy for
   * that, and it caught the one honest use too: `getFOMOMilestone` is the app's own next
   * round number, the SAME helper the vote meter reads, and "Next milestone at $600" states
   * a marker on a scale while promising nothing at it. Banning the noun would have forced
   * the money column to name that rung in a word the rest of the page does not use.
   *
   * So the reward SHAPES stay banned -- a milestone that rewards, unlocks, or is reached
   * "at" some benefit -- and the bare marker is allowed. The conduct promises below are
   * unchanged, because those are what the ruling was actually about.
   */
  it.each(allCopy())("%s promises no founding cohort or milestone reward", (_label, text) => {
    expect(text).not.toMatch(/founding spot/i);
    expect(text).not.toMatch(/spots left/i);
    expect(text).not.toMatch(/milestone (reward|bonus|perk|gift|tier|prize)/i);
    expect(text).not.toMatch(/(reward|bonus|perk|gift|tier|prize)s? (at|for) (each|every|this|the next) milestone/i);
    expect(text).not.toMatch(/\bunlocks at\b/i);
    expect(text).not.toMatch(/press push/i);
    expect(text).not.toMatch(/booking team/i);
  });
});

describe("the copy register's one exact exclamation exemption", () => {
  it("is narrow and still points at live takeover copy", () => {
    expect(RALLY_EXCLAMATION_EXEMPT).toEqual([
      "Almost done! Take the next step. Share today.",
    ]);
    expect(pledgeTakeoverStrings().map(([, text]) => text)).toEqual(
      expect.arrayContaining(RALLY_EXCLAMATION_EXEMPT)
    );
  });
});

describe("HOW_PLEDGING_WORKS", () => {
  it("covers every mechanism point the disclosure has to make", () => {
    const all = HOW_PLEDGING_WORKS.join(" ").toLowerCase();

    // The card is saved, not charged.
    expect(all).toMatch(/saved/);
    expect(all).toMatch(/nothing is charged/);
    // Charged only if the episode is published.
    expect(all).toMatch(/published/);
    // And never in the retired vocabulary.
    expect(all).not.toMatch(/\bconfirmed\b/);
    // Revocable until then.
    expect(all).toMatch(/revoke/);
    // The split, and who receives what.
    expect(all).toMatch(/earmark/);
    expect(all).toMatch(/platform fee/);
    // Identity disclosure to the receiving organization.
    expect(all).toMatch(/shared with/);
  });

  it("is a non-empty frozen list, so a caller cannot mutate the shared copy", () => {
    expect(HOW_PLEDGING_WORKS.length).toBeGreaterThan(3);
    expect(Object.isFrozen(HOW_PLEDGING_WORKS)).toBe(true);
  });
});

/**
 * A guard is worth exactly what its boundaries are, so they are asserted rather than
 * described. The first three cases are the ones a "deductib"-keyed scan let through.
 */
describe("the deductibility guard itself", () => {
  it.each([
    "You can claim a charitable deduction.",
    "This counts as a tax deduction.",
    "Your pledge is tax-deductible.",
  ])("catches the affirmative claim %p", (claim) => {
    const raised = sentencesRaisingDeductibility(claim);
    expect(raised).toHaveLength(1);
    // Caught precisely because it is NOT a denial.
    expect(raised[0]).not.toMatch(/\bnot\b/i);
  });

  it("passes the shipped denial", () => {
    for (const sentence of sentencesRaisingDeductibility(PLEDGE_NOT_DEDUCTIBLE_SENTENCE)) {
      expect(sentence).toMatch(/\bnot\b/i);
    }
  });

  // The fee genuinely IS deducted from the pledge (D3). Flagging that would make the guard
  // fire on correct copy, which is how a guard gets disabled.
  it("does not fire on the fee being deducted", () => {
    expect(sentencesRaisingDeductibility("The platform fee is deducted from your pledge.")).toHaveLength(0);
  });
});

/**
 * The charge-trigger guard's boundaries, asserted for the same reason the deductibility guard's
 * are: this one shipped with a documented exemption its regex did not implement, and a comment
 * is not a test.
 */
describe("the charge-trigger guard itself", () => {
  it.each([
    "You are charged only if the episode happens.",
    "Nothing moves unless it happens.",
    "We charge you if this happens.",
  ])("catches %p, which names the trigger as happening", (claim) => {
    expect(namesTheTriggerWrongly(claim)).toBe(true);
  });

  /**
   * The 2026-08-19 half. Every one of these is a sentence that shipped somewhere in this
   * feature before the ruling, in the word order it shipped in, because the first version of
   * this guard was a list of phrasings and it missed two of the three orders.
   */
  it.each([
    "You are charged only if the episode is confirmed.",
    "If the episode is not confirmed on or before Nov 4, 2026, this pledge lapses.",
    "This pledge closed without the episode being confirmed.",
    "Still waiting on the episode. You can revoke this pledge until it is confirmed.",
    "Charged only if confirmed.",
    "Charged if confirmed",
  ])("catches %p, which names the trigger as confirmation", (claim) => {
    expect(namesTheTriggerWrongly(claim)).toBe(true);
  });

  /**
   * THE OTHER SIDE OF THE RULING, and the reason it is a scoped guard rather than a ban on
   * the word. A fan confirming their own terms is a real, separate act this product asks for
   * on four routes; a guard that fired on these would be deleted within a week.
   */
  it.each([
    "Confirm these terms",
    "Pledge confirmation",
    "Before you confirm you see the exact amount earmarked for the beneficiary.",
    "This pledge still needs you to confirm its terms before it can be charged.",
    "Your card details changed, so we need you to confirm these terms again before this pledge can be charged.",
    "You can renew that window once. No pledge stays open longer than 180 days from the day you first confirm it.",
    "This pledge is still a draft, so you can change its amount before confirming.",
  ])("does not fire on %p, where the FAN is the one confirming", (fine) => {
    expect(namesTheTriggerWrongly(fine)).toBe(false);
  });

  /**
   * The exemption, keyed to the string four pledge routes really send (reaffirm, consent,
   * reactivate, renew). If this ever fails, the guard has started firing on a retry message and
   * the fix is the guard, not the copy.
   */
  it.each([
    "Your confirmation was recorded but not attached to this pledge. Confirm once more, and contact team@dlogos.xyz if it happens again.",
    "Confirm once more, and contact us if this happens again.",
    "What happens now: your card is saved and nothing is charged.",
  ])("does not fire on %p", (fine) => {
    expect(namesTheTriggerWrongly(fine)).toBe(false);
  });

  /** The shipped trigger sentences say "published", which is the whole point of the rule. */
  it("passes the sentences the surfaces actually render", () => {
    expect(namesTheTriggerWrongly(PLEDGE_CHARGE_CONDITION_SENTENCE)).toBe(false);
    expect(namesTheTriggerWrongly(PLEDGE_CHARGE_CONDITION_SHORT)).toBe(false);
    expect(namesTheTriggerWrongly(PLEDGE_NOTHING_CHARGED_UNTIL_SENTENCE)).toBe(false);
    expect(PLEDGE_CHARGE_CONDITION_SENTENCE).toMatch(/published/i);
  });
});

describe("PLEDGE_NOT_DEDUCTIBLE_SENTENCE (F5)", () => {
  it("denies deductibility plainly and says why", () => {
    expect(PLEDGE_NOT_DEDUCTIBLE_SENTENCE).toMatch(/not tax-deductible/i);
    // The reason, not just the refusal: dLogos is the agent, not the recipient.
    expect(PLEDGE_NOT_DEDUCTIBLE_SENTENCE).toMatch(/not a charity/i);
    expect(PLEDGE_NOT_DEDUCTIBLE_SENTENCE).toMatch(/as your agent/i);
  });

  it("is the same sentence the consent clause renders, so the two cannot drift", () => {
    expect(PLEDGE_CONSENT_CLAUSES.deductibility()).toBe(PLEDGE_NOT_DEDUCTIBLE_SENTENCE);
  });
});

/**
 * The two hoisted sentences, and the property that makes hoisting them worth anything: every
 * section that states the fact must render the SAME STRING, not a similar one. A delegation
 * quietly replaced by a local paraphrase is exactly the drift the hoist exists to prevent, and
 * it would pass every register rule above.
 */
describe("the sentences more than one document states", () => {
  const org = "Girls Who Code";

  it("states the breakdown identically wherever it appears", () => {
    const canonical = PLEDGE_BREAKDOWN_SENTENCE("$23.75", "$1.25", org);

    expect(PLEDGE_RECEIPT_COPY.affirmed.breakdown("$23.75", "$1.25", org)).toBe(canonical);
    expect(PLEDGE_RECEIPT_COPY.preChargeNotice.breakdown("$23.75", "$1.25", org)).toBe(canonical);
    expect(PLEDGE_RECEIPT_COPY.chargeSucceeded.breakdown("$23.75", "$1.25", org)).toBe(canonical);
  });

  /**
   * Revocation, lapse and closure differ in what caused them and agree completely on what
   * they mean for the card, the fee and the earmark. A backer may receive two of these.
   */
  it("states the nothing-was-charged consequence identically in all three endings", () => {
    const canonical = PLEDGE_NOTHING_CHARGED_SENTENCE("$23.75", org);

    expect(PLEDGE_RECEIPT_COPY.revoked.consequence("$23.75", org)).toBe(canonical);
    expect(PLEDGE_RECEIPT_COPY.expired.consequence("$23.75", org)).toBe(canonical);
    expect(PLEDGE_RECEIPT_COPY.pledgingClosed.consequence("$23.75", org)).toBe(canonical);
  });

  it("names all three consequences, so no ending leaves one of them open", () => {
    const sentence = PLEDGE_NOTHING_CHARGED_SENTENCE("$23.75", org);
    expect(sentence).toMatch(/nothing was charged/i);
    expect(sentence).toMatch(/no platform fee/i);
    expect(sentence).toContain("$23.75");
    expect(sentence).toContain(org);
  });
});

describe("the renewal reminder schedule", () => {
  it("is the three offsets §6 names, furthest first", () => {
    expect([...PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS]).toEqual([14, 7, 2]);
  });

  /**
   * The label is DERIVED, so the key suffix and the schedule cannot disagree. A tabulated
   * label would let `t3` be filed against the 2-day reminder, which inserts cleanly and sends
   * on the wrong day.
   */
  it("derives each label from its own number", () => {
    for (const offsetDays of PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS) {
      expect(pledgeRenewalReminderOffsetLabel(offsetDays)).toBe(`t${offsetDays}`);
    }
    expect(new Set(PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS.map(pledgeRenewalReminderOffsetLabel)).size).toBe(
      PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS.length
    );
  });

  it("recognizes only the scheduled offsets", () => {
    for (const offsetDays of PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS) {
      expect(isPledgeRenewalReminderOffset(offsetDays)).toBe(true);
    }
    for (const notScheduled of [0, 1, 3, 13, 21, 90, -7]) {
      expect(isPledgeRenewalReminderOffset(notScheduled)).toBe(false);
    }
  });

  /**
   * The reminders have to fit inside the window they are reminding about. An offset at or
   * beyond 90 days would be scheduled before the pledge existed, and the enqueue's
   * skip-if-past rule would silently drop it on every pledge rather than on the late-affirmed
   * ones it is for.
   */
  it("fits inside the pledge window", () => {
    for (const offsetDays of PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS) {
      expect(offsetDays).toBeGreaterThan(0);
      expect(offsetDays).toBeLessThan(PLEDGE_EXPIRY_WINDOW_DAYS);
    }
  });

  /** A grace period cannot outlive the authorization it is trying to use. */
  it("keeps the decline grace period shorter than the window itself", () => {
    expect(PLEDGE_DECLINE_GRACE_DAYS).toBeGreaterThan(0);
    expect(PLEDGE_DECLINE_GRACE_DAYS).toBeLessThan(PLEDGE_EXPIRY_WINDOW_DAYS);
  });
});

describe("PLEDGE_CONSENT_CLAUSES", () => {
  it("names the organization in the earmark clause, so the direction has a target", () => {
    expect(PLEDGE_CONSENT_CLAUSES.earmark("$23.75", "Girls Who Code")).toContain("Girls Who Code");
    expect(PLEDGE_CONSENT_CLAUSES.earmark("$23.75", "Girls Who Code")).toContain("$23.75");
  });

  it("states the fee as the authorized dollar figure", () => {
    expect(PLEDGE_CONSENT_CLAUSES.fee("$1.25")).toContain("$1.25");
    expect(PLEDGE_CONSENT_CLAUSES.fee("$1.25")).toMatch(/authoriz/i);
  });

  /**
   * The EIN is what identifies a charity in the recipient-of-record chain, so it is the one
   * identifier this sentence still carries. The assignment UUID it used to carry left on the
   * 2026-08-19 simplification; `consentV2.test.ts` pins where it went instead.
   */
  it("names the organization and its EIN, and nothing machine-shaped", () => {
    const clause = PLEDGE_CONSENT_CLAUSES.beneficiary("Girls Who Code", "12-3456789");
    expect(clause).toContain("Girls Who Code");
    expect(clause).toContain("12-3456789");
    expect(clause).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
    expect(clause).not.toMatch(/assignment/i);
  });

  it("omits the EIN rather than printing a placeholder when it is unknown", () => {
    const clause = PLEDGE_CONSENT_CLAUSES.beneficiary("Girls Who Code", null);
    expect(clause).toContain("Girls Who Code");
    expect(clause).not.toMatch(/EIN/);
    expect(clause).not.toMatch(/null|undefined|unknown/i);
  });

  it("discloses identity to the charity in BOTH toggle states (O3)", () => {
    const shown = PLEDGE_CONSENT_CLAUSES.identity(true, "Girls Who Code");
    const withheld = PLEDGE_CONSENT_CLAUSES.identity(false, "Girls Who Code");

    expect(shown).toMatch(/shown/i);
    expect(withheld).toMatch(/withheld/i);
    // The disclosure to the receiving organization does not depend on the toggle.
    for (const clause of [shown, withheld]) {
      expect(clause).toContain("Girls Who Code");
      expect(clause).toMatch(/shared with/i);
    }
  });
});

/**
 * D5's SYNDICATED QUALIFIER (P6a U12, P6-R2).
 *
 * It goes through every register rule above by being in `allCopy()`. What is
 * asserted here is what those rules cannot see: a CHARACTER CEILING, and that the
 * wording satisfies Friction 4's two constraints at once -- the conditional is
 * carried, and it is carried in the PUBLISHED vocabulary rather than either of the
 * two families the net bans for a stated reason.
 */
describe("the syndicated charge qualifier", () => {
  it("fits the ceiling a share card sets", () => {
    expect(PLEDGE_CHARGE_CONDITION_QUALIFIER.length).toBeLessThanOrEqual(PLEDGE_QUALIFIER_MAX_CHARS);
  });

  it("still carries the conditional -- a qualifier that dropped it would be worse than none", () => {
    expect(PLEDGE_CHARGE_CONDITION_QUALIFIER.toLowerCase()).toContain("only if");
  });

  it("expresses that conditional as PUBLISHED, the one term the mechanism copy uses", () => {
    expect(PLEDGE_CHARGE_CONDITION_QUALIFIER.toLowerCase()).toContain("published");
    // Both retired families are banned repo-wide; asserted here too so the reason travels
    // with the constant a future editor is looking at.
    expect(namesTheTriggerWrongly(PLEDGE_CHARGE_CONDITION_QUALIFIER)).toBe(false);
  });

  it("promises nothing about an amount, a date or a beneficiary", () => {
    expect(PLEDGE_CHARGE_CONDITION_QUALIFIER).not.toMatch(/\$|\d/);
    expect(PLEDGE_CHARGE_CONDITION_QUALIFIER).not.toMatch(/charit|donat|deduct/i);
  });
});
