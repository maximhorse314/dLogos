/**
 * WHAT A PLEDGE CARD IS ALLOWED TO SAY.
 *
 * Every money string here is IMPORTED from the shipped source, never retyped.
 * The pledging vocabulary was set by counsel and is enforced by a register
 * suite (`lib/pledging/__tests__/copyRegister.test.ts`); a share card is read
 * by strangers with no page around it, so it is the last place a paraphrase
 * should be invented. The two origins are:
 *
 *   `components/nomination/nominationPledgeCopy.ts` — the SURFACE sentences the
 *     live Pledges section already says ("Pledged", "Next milestone at $500",
 *     "one private", "Be the founding pledge.", the "Pledge" button);
 *   `lib/pledging/shared.ts` — `formatCents`, so a figure on a card and a
 *     figure on the page round the same way.
 *
 * WHAT A CARD DELIBERATELY DOES NOT CARRY. The charge condition, the agency
 * sentence and the non-deductibility sentence all exist in `lib/pledging/copy.ts`
 * and none of them is drawn here. A share card is small, the mechanism needs
 * three sentences to state honestly, and a compressed version of a legal
 * obligation is worse than none: the card states the amount, the people, the
 * beneficiary and the ask, and the page states the mechanism. The shipped
 * personal backer card made the same call and its absence is pinned by
 * `backerCardQualifier.test.ts`.
 *
 * "released to", never "we donate". "pledged", never "raised". Nothing here
 * says a charity has received anything, because none has.
 */

import { NOMINATION_PLEDGE_SECTION_COPY } from "@/lib/nomination/nominationPledgeCopy";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import { formatCents } from "@/lib/pledging/shared";
import { plural } from "../shared/copy";
import type { CopySegment } from "../shared/copy";
import type { NominationPledgeCardData, NominationPledgeData, PledgeBeneficiary } from "../shared/types";

/**
 * "PLEDGED" — the section's own word for the act, set as a print label.
 *
 * SOURCED FROM `recentPledgeVerb` BECAUSE THE EYEBROW IT USED TO READ IS GONE.
 * This was `totalEyebrow`, which develop deleted in 9022d2be9 ("drop the Pledged
 * eyebrow from the money column") — a decision about the PAGE, where the heading
 * already names what the money is for. A share card has no heading around it, so
 * the figure still needs a label, and the register's rule is that the word is
 * imported rather than retyped. `recentPledgeVerb` is the section's own verb for
 * a pledge ("Sarah pledged $25") and uppercases to exactly the approved artwork's
 * label. The alternative, the rail card's `labelPledged`, reads "Pledged so far",
 * which states a second time what "from 8 backers" on the next line already says.
 *
 * ONE ORIGIN, TWO CASINGS. The milestone card's sub-line opens with the same verb
 * in sentence case, so both are derived here rather than written twice: the label
 * and the sentence cannot come to disagree about the word.
 */
const PLEDGED_VERB = NOMINATION_PLEDGE_SECTION_COPY.recentPledgeVerb;
export const PLEDGE_EYEBROW = PLEDGED_VERB.toUpperCase();
/** "Pledged" — the same verb opening a sentence. */
const PLEDGED_SENTENCE_LEAD = PLEDGED_VERB.charAt(0).toUpperCase() + PLEDGED_VERB.slice(1);
/** "BENEFICIARY" — the section's own word for the destination. */
export const BENEFICIARY_EYEBROW = NOMINATION_PLEDGE_SECTION_COPY.beneficiaryEyebrow.toUpperCase();
/** "Pledge" — the section's own button. */
export const CTA_PLEDGE = NOMINATION_PLEDGE_SECTION_COPY.cta;
/** "Be the founding pledge." — the section's empty state, verbatim. */
export const FOUNDING_HEADLINE = NOMINATION_PLEDGE_SECTION_COPY.emptyHeadline;

/**
 * The 2026-10 founding card's own words (nomination-founding-pledge template):
 * "Be the first to pledge" over "Open the fund that brings {guest} to
 * {podcast}". The card's words, not the section's empty state, so they live
 * beside it rather than replacing it; the same banned-vocabulary guard covers both.
 */
export const FOUNDING_CARD_HEADLINE = "Be the first to pledge";
export const FOUNDING_CARD_LEAD = "Open the fund that brings";

/** The money, formatted the way every pledging surface formats it. */
export function pledgeAmountLabel(cents: number): string {
  return formatCents(cents);
}

/**
 * The next rung, from the app's OWN ladder helper on WHOLE DOLLARS — the same
 * call the live section makes, so a fan meets one ladder rather than two that
 * disagree. Never an invented goal.
 */
export function pledgeMilestoneCents(totalCents: number): number {
  return getFOMOMilestone(Math.floor(totalCents / 100)) * 100;
}

/** "Next milestone at $500", the section's own line. */
export function pledgeMilestoneLine(totalCents: number): string {
  return NOMINATION_PLEDGE_SECTION_COPY.nextGoalLine(pledgeAmountLabel(pledgeMilestoneCents(totalCents)));
}

/**
 * The gap to that rung. `getFOMOMilestone` always returns a rung ABOVE the
 * count, so the gap is never zero and the card never counts down to nothing.
 */
export function pledgeMilestoneGapCents(totalCents: number): number {
  return Math.max(0, pledgeMilestoneCents(totalCents) - totalCents);
}

/** "$35 to go", the section's own phrase for the remainder. */
export function pledgeGoalRemaining(totalCents: number): string {
  return NOMINATION_PLEDGE_SECTION_COPY.goalRemaining(pledgeAmountLabel(pledgeMilestoneGapCents(totalCents)));
}

/** "8 backers", the section's own count phrase. */
export function backerCountLabel(count: number): string {
  return NOMINATION_PLEDGE_SECTION_COPY.backerCountLabel(count);
}

/**
 * "from 8 backers, one private." — D7's pair, with the privacy tally appended
 * only when there is one. A nomination where nobody chose privacy says nothing
 * about privacy, rather than "0 private", which would invite the reader to
 * wonder who the zero is about (the section's own rule).
 */
export function backerLine(backerCount: number, privateCount: number | null): string {
  const base = `from ${backerCountLabel(backerCount)}`;
  if (privateCount === null || privateCount <= 0) return `${base}.`;
  return `${base}, ${NOMINATION_PLEDGE_SECTION_COPY.privateBackerTail(privateCount)}.`;
}

/**
 * "one private, seven named." — the backers card's own split, which it can only
 * say when it knows BOTH halves. Null when it does not.
 */
export function backerSplitLine(backerCount: number, privateCount: number | null): string | null {
  if (privateCount === null || privateCount <= 0) return null;
  const named = backerCount - privateCount;
  if (named < 0) return null;
  const privatePart = NOMINATION_PLEDGE_SECTION_COPY.privateBackerTail(privateCount);
  return `${privatePart}, ${named.toLocaleString()} named.`;
}

/** "for {Guest} on {Show}." under the figure. */
export function pledgeForPair(d: Pick<NominationPledgeData, "guest" | "podcast">): CopySegment[] {
  return [
    { text: "for ", tone: "ink" },
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "ink" },
    { text: d.podcast.name, tone: "show" },
    { text: ".", tone: "ink" },
  ];
}

/**
 * "Pledged $465 from 8 backers for {Guest} on {Show}." — the milestone card's
 * sub-line. The verb is the section's own pledge verb in sentence case; the amount and
 * the count travel together because D7 says an amount never renders alone.
 */
export function pledgedBySentence(d: NominationPledgeData, totalCents: number, backerCount: number): CopySegment[] {
  return [
    { text: `${PLEDGED_SENTENCE_LEAD} `, tone: "muted" },
    { text: pledgeAmountLabel(totalCents), tone: "person" },
    { text: ` from ${backerCountLabel(backerCount)} for `, tone: "muted" },
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "muted" },
    { text: d.podcast.name, tone: "show" },
    { text: ".", tone: "muted" },
  ];
}

/** "pledged $465 for {Guest} on {Show}." — the backers card's sentence. */
export function backersPledgedSentence(d: NominationPledgeData, totalCents: number): CopySegment[] {
  return [
    { text: "pledged ", tone: "ink" },
    { text: pledgeAmountLabel(totalCents), tone: "person" },
    { text: " for ", tone: "ink" },
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "ink" },
    { text: d.podcast.name, tone: "show" },
    { text: ".", tone: "ink" },
  ];
}

/** "backers" beside the figure, agreeing with it. */
export function backersUnit(count: number): string {
  return plural(count, "backer").replace(/^[\d,]+\s/, "");
}

/* ── One fan's pledge: the three rally-deck templates ─────────────────── */

/**
 * "I PLEDGED": the figure card's eyebrow, in the backer's own voice. The verb is
 * the section's (`recentPledgeVerb`), so the card and the page conjugate the
 * same word; the first person is right because the card is the fan's own post,
 * the way the casual tone card says "I want {guest} on {show}".
 */
export const PLEDGE_FIGURE_EYEBROW = `I ${PLEDGED_VERB}`.toUpperCase();

/** "to {cause}": where the earmark goes, the cause in the beneficiary blue. */
export function pledgeToCause(beneficiary: Pick<PledgeBeneficiary, "name">): CopySegment[] {
  return [
    { text: "to ", tone: "ink" },
    { text: beneficiary.name, tone: "cause" },
  ];
}

/**
 * The cause card's lead: who pledged and how much, from exactly what is held.
 *
 *   "{Name} pledged {$X}"   a named backer with the figure shown
 *   "{Name} pledged"        a named backer who hid the figure
 *   "Pledged {$X}"          a private backer; the figure shown
 *   "Pledged"               a private backer who hid the figure
 *
 * A PRIVATE BACKER IS NEVER NAMED AND NEVER GIVEN A STAND-IN ("a fan",
 * "Anonymous"): the reader gets one fewer fact, not an invented one. The
 * figure is the money tone (gold), the rest is ink.
 */
export function pledgeCauseLead(d: Pick<NominationPledgeCardData, "backer" | "amountCents">): CopySegment[] {
  const lead = d.backer ? `${d.backer.name} ${PLEDGED_VERB}` : PLEDGED_SENTENCE_LEAD;
  if (d.amountCents === null) return [{ text: lead, tone: "ink" }];
  return [
    { text: `${lead} `, tone: "ink" },
    { text: pledgeAmountLabel(d.amountCents), tone: "money" },
  ];
}

/**
 * "for {Guest} on {Show}": the pairing under each pledge card's statement, as
 * the 2026-10 pledge designs set it (no closing stop: it reads as a caption,
 * not a sentence). The names keep their identity inks, the glue words are muted.
 */
export function pledgeCaption(d: Pick<NominationPledgeData, "guest" | "podcast">): CopySegment[] {
  return [
    { text: "for ", tone: "muted" },
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "muted" },
    { text: d.podcast.name, tone: "show" },
  ];
}

/**
 * Every fixed string the three pledge templates can print, for the register
 * suite (`lib/pledging/__tests__/copyRegister.test.ts`): the eyebrows and each
 * shape of the lead, built from a sample so the dynamic ones are policed too.
 */
export function pledgeCardStrings(): Array<[string, string]> {
  const backer = { name: "Sarah K.", imageUrl: null };
  const text = (segments: CopySegment[]) => segments.map((s) => s.text).join("");
  return [
    ["pledgeCard.figureEyebrow", PLEDGE_FIGURE_EYEBROW],
    ["pledgeCard.pairEyebrow", PLEDGE_EYEBROW],
    ["pledgeCard.lead.namedWithAmount", text(pledgeCauseLead({ backer, amountCents: 2500 }))],
    ["pledgeCard.lead.named", text(pledgeCauseLead({ backer, amountCents: null }))],
    ["pledgeCard.lead.privateWithAmount", text(pledgeCauseLead({ backer: null, amountCents: 2500 }))],
    ["pledgeCard.lead.private", text(pledgeCauseLead({ backer: null, amountCents: null }))],
    ["pledgeCard.toCause", text(pledgeToCause({ name: "Against Malaria Foundation" }))],
    ["pledgeCard.caption", text(pledgeCaption({ guest: { name: "Michael Saylor", imageUrl: null }, podcast: { name: "The Joe Rogan Experience", imageUrl: null } }))],
  ];
}
