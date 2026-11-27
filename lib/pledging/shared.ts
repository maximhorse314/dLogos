// The send-now split presets (PLEDGE_SPLIT_PRESETS / getSplitPresetById /
// calculateSplitAmounts) are gone with D1: every pledge is 0 now / 100 later, so there
// is nothing to choose between. calculateSplitAmountsFromPercentages stays, because
// the columns and the consent snapshot are still keyed on percentages.
import {
  PLEDGE_CONSENT_CLAUSES,
  PLEDGE_CONSENT_SECTION_HEADERS,
  PLEDGE_MAX_TOTAL_WINDOW_DAYS,
  PLEDGE_RENEWAL_LIMIT,
} from "@/lib/pledging/copy";

import { PLEDGE_EXPIRY_WINDOW_DAYS } from "@/lib/pledging/copy";
export { PLEDGE_EXPIRY_WINDOW_DAYS };

// Re-exported so a caller needs one import site for the window facts, rather than
// having to know that the renewal ceiling lives next to the clause that states it.
export { PLEDGE_MAX_TOTAL_WINDOW_DAYS, PLEDGE_RENEWAL_LIMIT };

/**
 * The amount bounds (O1, provisional pending Ankit's veto).
 *
 * $1 floor: below it the 50c minimum fee would exceed the pledge.
 * $250,000 ceiling: a literal, because "Stripe's maximum" is not one number (12 digits
 * on most networks, 9 on Amex, and Stripe's own API doc and support page disagree). A
 * self-serve cap with a manual path above it is the standing recommendation; this is
 * the self-serve half.
 *
 * The DB carries the same numbers as a CHECK. These two must agree: zod refusing at
 * 250,001 while the CHECK refuses at 100,001 would turn a validation message into an
 * opaque 23514.
 */
export const PLEDGE_MIN_AMOUNT_CENTS = 100;
export const PLEDGE_MAX_AMOUNT_CENTS = 25_000_000;

/**
 * The consent preimage's version, bumped from "split-pledge-v1" to "2.0" because v2
 * changes what the text SAYS, not just how it is worded: the earmark, the fee's own
 * authorized clause, the beneficiary's identity, the renewal ceiling, the agency
 * statement and the identity disclosure are all new obligations.
 *
 * Defined here rather than in `server.ts` (which re-exports it) because
 * `buildConsentRenderSnapshot` stamps it and `server.ts` imports from this module, so
 * the other direction would be a cycle.
 */
export const PLEDGE_CONSENT_VERSION = "2.0";

export function calculateSplitAmountsFromPercentages(
  totalAmountCents: number,
  splitNowPercent: number,
  splitLaterPercent: number
) {
  const sendNowAmount = Math.round((totalAmountCents * splitNowPercent) / 100);

  return {
    sendNowAmount,
    sendLaterAmount: totalAmountCents - sendNowAmount,
    splitNowPercent,
    splitLaterPercent,
  };
}

export function estimatePledgeFeeCents(totalAmountCents: number): number {
  return Math.max(50, Math.round(totalAmountCents * 0.05));
}

/**
 * Split the total fee proportionally across the send_now and send_later
 * portions so each portion can be disbursed to the beneficiary net of its
 * share of the fee. The send_later amount absorbs any rounding remainder so
 * the two portions sum back to exactly the total fee.
 */
export function apportionPledgeFeeCents(
  totalAmountCents: number,
  sendNowAmountCents: number,
  sendLaterAmountCents: number
): { sendNowFeeCents: number; sendLaterFeeCents: number; totalFeeCents: number } {
  const totalFeeCents = estimatePledgeFeeCents(totalAmountCents);

  if (totalAmountCents <= 0) {
    return { sendNowFeeCents: 0, sendLaterFeeCents: 0, totalFeeCents: 0 };
  }

  // Special-case the extremes so we never route fees to an empty portion.
  if (sendNowAmountCents === 0) {
    return { sendNowFeeCents: 0, sendLaterFeeCents: totalFeeCents, totalFeeCents };
  }
  if (sendLaterAmountCents === 0) {
    return { sendNowFeeCents: totalFeeCents, sendLaterFeeCents: 0, totalFeeCents };
  }

  const sendNowFeeCents = Math.round((totalFeeCents * sendNowAmountCents) / totalAmountCents);
  const sendLaterFeeCents = totalFeeCents - sendNowFeeCents;

  return { sendNowFeeCents, sendLaterFeeCents, totalFeeCents };
}

/**
 * DISPLAY money. `minimumFractionDigits: 0` on purpose: "$25" reads better than "$25.00"
 * in a dashboard column or an admin queue, which is where all ~20 of this function's call
 * sites live.
 *
 * NOT safe for the consent preimage, where it renders 50 cents as "$0.5". Use
 * `formatConsentMoney` there, and see that function for why the two stay separate.
 */
export function formatCents(cents: number) {
  // Whole dollars drop the decimals ("$10"); anything fractional carries BOTH
  // ("$9.50", "$0.50"). A floor of 0 with a cap of 2 let Intl render one lone
  // decimal ("$9.5"), which read as a typo on the pledge dashboard — money is
  // either round or two places, never one.
  const hasCents = cents % 100 !== 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  }).format(cents / 100);
}

/**
 * DISPLAY date, rendered in the READER's timezone, which is what "created Aug 12" on a
 * dashboard should do.
 *
 * NOT safe for the consent preimage. Use `formatConsentDate` there.
 */
export function formatDate(dateString: string) {
  return new Date(dateString).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * CONSENT money. Always two decimals.
 *
 * The preimage is the legally operative sentence AND it is byte-compared, so it cannot
 * borrow the display formatter: at the $10 default that rendered "You authorize dLogos to
 * retain $0.5" and "You direct $9.5", which is malformed money in the one sentence that
 * has to be exact. Always two rather than "two only when needed", so the sentence reads
 * the same shape at every amount and no future amount can reintroduce the artifact.
 *
 * A SEPARATE function rather than a fix to `formatCents`, deliberately: that one has ~20
 * display call sites across the admin queues, the pledges dashboard and the completion
 * page. Turning every "$25" in the product into "$25.00" is a visual change nobody asked
 * for, in files this track does not own.
 */
export function formatConsentMoney(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

/**
 * CONSENT date, pinned to UTC. The sharpest defect this phase had.
 *
 * `formatDate` resolves in the RUNNING PROCESS's timezone, and `expires_at` inherits the
 * draft's UTC time-of-day, so a pledge drafted between 00:00 and 08:00 UTC renders as the
 * PREVIOUS day anywhere west of UTC. Server and client would then compose different
 * sentences from identical facts, the byte comparison at confirm would refuse, and it
 * would refuse forever for that pledge, with nothing on either side looking wrong.
 *
 * Pinning UTC makes the date a property of the pledge rather than of whoever rendered it,
 * which is also what the column already means (the DB stores a UTC instant). The one
 * consequence, stated plainly: a backer in Auckland may read a date one day behind their
 * own calendar. That is the right trade for a hashed artifact.
 *
 * The client echoing the server's stored text (`PreparedPledgeIntent.consent_text`) is
 * belt-and-braces ON TOP of this, not the fix: a client that recomposes locally must
 * still land on the same bytes.
 *
 * SECOND CONSUMER, AND THE COUPLING IS LOAD-BEARING (P3, R7). The receipt emails in
 * `lib/pledging/emails/` restate the charge deadline, and they restate it through THIS
 * function, never `formatDate`. The two documents are read together: the hashed consent is
 * what the fan agreed to and the receipt is what they were told they agreed to. If the
 * receipt resolved `expires_at` in the sending process's timezone it would print a
 * different deadline from the artifact it cites, for pledges drafted 00:00-08:00 UTC, in
 * writing, on the one pair of documents a dispute turns on. Renderers therefore take a
 * pre-formatted LABEL and cannot format a date at all; `enqueuePledgeCommunication` is the
 * only place that calls this on a receipt's behalf.
 */
export function formatConsentDate(dateString: string) {
  return new Date(dateString).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function getPledgeExpiryWindowLabel(days: number = PLEDGE_EXPIRY_WINDOW_DAYS) {
  if (days === 90) return "next 3 months";
  if (days === 180) return "next 6 months";
  return `next ${days} days`;
}

/**
 * The earmark (D3): what the backer directs to the charity, after dLogos's fee.
 *
 * Derived rather than chosen, and stored, because it is the figure the consent text
 * authorizes and the figure the remittance has to match. The DB enforces
 * `earmark_cents + fee_cents = total_amount_cents`; this is the one place the app
 * computes it, so the two cannot drift.
 *
 * A fee larger than the total is refused here rather than left to the CHECK: 23514 on
 * a fan's pledge tells nobody which of the three numbers was wrong.
 */
export function computePledgeEarmarkCents(totalAmountCents: number, feeCents: number): number {
  if (feeCents > totalAmountCents) {
    throw new Error(
      `Pledge fee (${feeCents}) exceeds the pledge total (${totalAmountCents}); the earmark cannot be negative`
    );
  }

  return totalAmountCents - feeCents;
}

/**
 * Everything the v2 consent preimage interpolates. Required, not optional: the whole
 * value of the artifact is that these facts are the operative ones, so a caller that
 * cannot supply the beneficiary's identity must not be able to produce a
 * consent-shaped string without it.
 */
export interface PledgeConsentInput {
  totalAmountCents: number;
  earmarkCents: number;
  feeCents: number;
  beneficiaryName: string;
  beneficiaryEin?: string | null;
  /**
   * `nomination_beneficiaries.id` — pins WHICH assignment the fan agreed to.
   *
   * REQUIRED, and still stored, though `buildPledgeConsentText` no longer prints it
   * (2026-08-19). `buildConsentRenderSnapshot` writes it beside the hash, which is what
   * makes a later admin reassignment provable. Do not drop the field because the
   * sentence stopped naming it.
   */
  beneficiaryAssignmentId: string;
  expiresAt: string;
  isPublic: boolean;
}

export interface ConsentRenderSnapshotInput extends PledgeConsentInput {
  sendNowAmountCents: number;
  sendLaterAmountCents: number;
  splitNowPercent: number;
  splitLaterPercent: number;
}

/**
 * The hashed consent preimage, v2.
 *
 * v1 interpolated exactly two facts (the send-later amount and the expiry date), so a
 * changed fee, split or recipient NAME produced an identical digest — the hash could
 * not tell a fan's affirmation apart from terms they had never seen. v2 carries every
 * fact the agreement turns on, in a fixed order, composed from `copy.ts` so the
 * sentences a fan reads and the sentences that are hashed are literally the same
 * strings.
 *
 * ORDER IS STILL THE CONTRACT: total, earmark, fee, beneficiary, charge trigger, renewal
 * ceiling, revocation, agency, deductibility, identity. Do not reorder without minting a
 * new version: the hash is over this exact composition.
 *
 * READABILITY PASS: the ten clauses used to join with a single space into one
 * paragraph, which a fan could not scan. Every sentence a confirm screen renders and a
 * court would read is still exactly the string `PLEDGE_CONSENT_CLAUSES` returns, and
 * they compose as a one-line lead (`total`, which is what the fan commits to in full)
 * followed by THREE headed, bulleted groups from `PLEDGE_CONSENT_SECTION_HEADERS`:
 * where the money goes (earmark, fee, beneficiary), when you are charged (charge,
 * renewal, revocation), and what dLogos is and shares (agency, deductibility, identity).
 *
 * THE 2026-08-19 SIMPLIFICATION did two things and neither reordered a clause. Five
 * groups became three by merging only ADJACENT ones, so the fixed order the hash is
 * taken over is byte-for-byte the same sequence of clauses it always was. And the
 * beneficiary clause dropped the assignment UUID, which is the one change here that
 * removes a FACT rather than a line break: see `PLEDGE_CONSENT_CLAUSES.beneficiary` for
 * what that gives up and why `beneficiary_assignment_id` on the snapshot below still
 * covers it.
 *
 * Composed with `\n` and a blank line between groups, not `join(" ")`. That is a real
 * change to the hashed bytes — restructuring form, not substance, still changes the
 * hash of a document whose whole job is to be byte-compared — so a pending draft
 * consented under the old paragraph form will legitimately fail
 * `consentStillDescribesDraft` and prompt a redraft rather than silently comparing
 * unequal artifacts as if they matched. `PLEDGE_CONSENT_VERSION` is deliberately left at
 * "2.0": nothing the fan is agreeing to changed, only how it is laid out, and several
 * mocks outside this module pin that literal (see `pages/api/v2/pledges/[id]/__tests__`).
 *
 * `identity()` stays ONE bullet, not two, even though it states two facts (the
 * visibility toggle, then the unconditional disclosure to the organization): it is
 * called directly, as a single string, by `components/pledges/PledgeRenewalPanel.tsx`
 * and `components/podcast/pledging/PhaseOnePledgeFlow.tsx`, so splitting its contract
 * here would silently change what those surfaces render.
 *
 * Money and dates go through the CONSENT formatters, never the display ones. See
 * `formatConsentDate` (a timezone-dependent date made every confirm fail for pledges
 * drafted 00:00-08:00 UTC) and `formatConsentMoney` ("$0.5" in the operative sentence).
 *
 * DISPLAY NOTE for whoever renders this: it is line-broken with real `\n`s now. The one
 * place it renders today, `components/podcast/pledging/PhaseOnePledgeFlow.tsx`'s
 * `<p data-testid="consent-text">{consentText}</p>`, has no `className` and will collapse
 * every line onto one under normal HTML whitespace handling — the fix is
 * `className="whitespace-pre-line"` on that `<p>` (not made here; that file belongs to a
 * concurrent implementer).
 */
export function buildPledgeConsentText(input: PledgeConsentInput): string {
  const c = PLEDGE_CONSENT_CLAUSES;
  const h = PLEDGE_CONSENT_SECTION_HEADERS;
  const bullet = (line: string) => `- ${line}`;

  return [
    c.total(formatConsentMoney(input.totalAmountCents)),
    "",
    h.whereItGoes,
    bullet(c.earmark(formatConsentMoney(input.earmarkCents), input.beneficiaryName)),
    bullet(c.fee(formatConsentMoney(input.feeCents))),
    bullet(c.beneficiary(input.beneficiaryName, input.beneficiaryEin)),
    "",
    h.whenCharged,
    bullet(c.charge(formatConsentDate(input.expiresAt))),
    bullet(c.renewal()),
    bullet(c.revocation()),
    "",
    h.whatDlogosIs,
    bullet(c.agency()),
    bullet(c.deductibility()),
    bullet(c.identity(input.isPublic, input.beneficiaryName)),
  ].join("\n");
}

/**
 * What was on screen when the fan confirmed, stored alongside the hash.
 *
 * Every v1 key is preserved. Rows written before this phase carry only those, and
 * `mapPledgeRowToContract` plus the pledge surfaces read them by name, so dropping one
 * would blank a legacy pledge's confirmed-terms panel rather than upgrade it.
 */
export function buildConsentRenderSnapshot(input: ConsentRenderSnapshotInput) {
  return {
    consent_text: buildPledgeConsentText(input),
    consent_text_version: PLEDGE_CONSENT_VERSION,
    total_amount_cents: input.totalAmountCents,
    earmark_cents: input.earmarkCents,
    send_now_amount_cents: input.sendNowAmountCents,
    send_later_amount_cents: input.sendLaterAmountCents,
    fee_cents: input.feeCents,
    recipient_organization_name: input.beneficiaryName,
    beneficiary_assignment_id: input.beneficiaryAssignmentId,
    beneficiary_ein: input.beneficiaryEin ?? null,
    is_public: input.isPublic,
    expires_at: input.expiresAt,
    split_now_percent: input.splitNowPercent,
    split_later_percent: input.splitLaterPercent,
  };
}
