/**
 * The renderer contract for pledging's money email.
 *
 * A renderer is PURE: facts in, `{subject, html, text}` out, no clock, no environment, no
 * I/O. That is not tidiness, it is what makes D10 possible. The rendered output is STORED
 * on the outbox row at enqueue time and never re-rendered, so "which exact words did this
 * fan receive" has to be answerable from the row forever. A renderer that read
 * `new Date()` or `process.env` would produce output the row could no longer explain.
 *
 * Two consequences worth stating because they look like omissions:
 *
 *  - Every date arrives as a PRE-FORMATTED LABEL, never an ISO string. The caller formats
 *    it with `formatConsentDate` (R7). If a renderer formatted its own dates it could pick
 *    a different timezone from the hashed consent and the two artifacts would state
 *    different deadlines for the same pledge, in writing, on the one pair of documents a
 *    dispute reads. See the note at `formatConsentDate` in `lib/pledging/shared.ts`.
 *  - Every money figure arrives as a PRE-FORMATTED LABEL too, from `formatConsentMoney`.
 *    Same reason, plus the register rule: the fee is `max(50c, 5%)`, so a template that
 *    tried to state a rate would be lying below $10 (O1).
 *
 * The link is passed in rather than derived, because `getBaseUrl()` reads the environment
 * and a renderer must not.
 */

/** What a renderer produces. The three columns the drainer sends, and nothing else. */
export interface RenderedPledgeEmail {
  subject: string;
  html: string;
  text: string;
}

/** Facts shared by every money email. */
export interface PledgeEmailBaseContext {
  /** Greeting name. Optional: a backer with no name on file gets an unaddressed email rather than "Hi null". */
  recipientName?: string | null;
  /** The show this pledge is for. Required — an unidentifiable receipt is not a receipt. */
  podcastName: string;
  /** The guest, when the nomination has one resolvable. */
  nomineeName?: string | null;
  /** Absolute. The fan's own pledges page, so "manage or revoke" is one click. */
  managePledgeUrl: string;
  /** `formatConsentMoney(total_amount_cents)`. */
  totalLabel: string;
}

/**
 * The affirmation receipt (R1, D7).
 *
 * Carries the breakdown, which is exactly why it also carries the deductibility denial:
 * a document that names a dollar figure and a charity in the same sentence is the document
 * a fan would otherwise read a deduction into.
 */
export interface PledgeAffirmedEmailContext extends PledgeEmailBaseContext {
  /** `formatConsentMoney(earmark_cents)`. */
  earmarkLabel: string;
  /** `formatConsentMoney(fee_cents)`. */
  feeLabel: string;
  beneficiaryName: string;
  /** `formatConsentDate(expires_at)` — the SAME formatter the hashed consent used (R7). */
  expiryLabel: string;
}

/** The revocation confirmation (D6). States what will now not happen, and to whom. */
export interface PledgeRevokedEmailContext extends PledgeEmailBaseContext {
  earmarkLabel: string;
  beneficiaryName: string;
  /** `formatConsentDate(cancelled_at)`. */
  revokedOnLabel: string;
}

/**
 * THE RENEWAL REMINDER (§6), and its context is deliberately the smallest of the six.
 *
 * These rows are DORMANT: enqueued at affirmation with a future `next_attempt_at`, rendered and
 * frozen up to 90 days before they send. So the context may carry only PLEDGE-INTRINSIC facts,
 * the ones the consent itself froze at that instant. An aggregate (the pot total, the backer
 * count, the number of other pledgers) would be stale by an unbounded amount by the time a fan
 * reads it, and a stale number in a money email is a false statement rather than a cosmetic
 * one. `assertReminderContextIsPledgeIntrinsic` enforces this at the enqueue, and the field
 * list here is the reason it can: everything below is fixed for the life of a consent.
 *
 * NO OFFSET FIELD, and that is not an omission. The reminder states an absolute date and never
 * a countdown (see `PLEDGE_RECEIPT_COPY.renewalReminder`), so which of the three this is
 * changes only WHEN the row sends, not what it says. That is also why one template serves all
 * three offsets.
 */
export interface PledgeRenewalReminderEmailContext extends PledgeEmailBaseContext {
  earmarkLabel: string;
  beneficiaryName: string;
  /** `formatConsentDate(expires_at)` — the deadline the hashed consent named (R7). */
  expiryLabel: string;
}

/** The lapse notice. Its job is to state that nothing was charged. */
export interface PledgeExpiredEmailContext extends PledgeEmailBaseContext {
  earmarkLabel: string;
  beneficiaryName: string;
  /** `formatConsentDate(expires_at)`. The window that has now closed. */
  expiryLabel: string;
}

/**
 * The pre-charge notice (§8.2). Fired at episode confirmation, so it is event-triggered and
 * carries no frozen-content risk.
 *
 * It states no date for the charge on purpose: charging is off platform-wide (R7), so any
 * timing claim would be false for as long as that holds.
 */
export interface PledgePreChargeNoticeEmailContext extends PledgeEmailBaseContext {
  earmarkLabel: string;
  feeLabel: string;
  beneficiaryName: string;
}

/** The charge receipt. The one document in this family where money has moved. */
export interface PledgeChargeSucceededEmailContext extends PledgeEmailBaseContext {
  earmarkLabel: string;
  feeLabel: string;
  beneficiaryName: string;
  /** `formatConsentDate(charged_at)`. */
  chargedOnLabel: string;
}

/**
 * The decline notice (§8.2's grace period).
 *
 * `cureDeadlineLabel` is the EARLIER of the grace end and `expires_at`, computed by the caller
 * from the ROW (S23) and handed over pre-formatted. A renewed pledge makes
 * `PLEDGE_EXPIRY_WINDOW_DAYS` a lie, and this is the phase that creates renewed pledges.
 *
 * There is deliberately NO decline-reason field. The issuer's code is not something we can
 * reliably interpret, and naming the wrong cause sends a fan to argue with the wrong party.
 */
export interface PledgeChargeFailedEmailContext extends PledgeEmailBaseContext {
  /** `formatConsentDate(...)` of the decline. */
  declinedOnLabel: string;
  /** `formatConsentDate(min(decline + grace, expires_at))`. */
  cureDeadlineLabel: string;
  /**
   * Absolute. Where a fan replaces the card, so the cure is one click.
   *
   * THE NAME IS TRUE AGAIN (P5-R10). P4 kept this field named `updateCardUrl` while pointing it at
   * bare `/pledges`, which had no card control — so the docstring described a destination that did not
   * exist, and the renderer's button had to be relabelled "View this pledge" to stop promising one.
   * P5 ships `/pledges/[id]/update-card`, so the field, its name, the docstring and the button agree
   * again. The producer is `services/pledges/webhook/shared.ts` (`recordChargeOutcomeCommunications`).
   */
  updateCardUrl: string;
}

/**
 * The closure notice (D9's mandatory email, R1's revoke-all).
 *
 * ONE DOCUMENT SAYS BOTH THINGS: pledging is closed AND this pledge is revoked. The ordinary
 * revocation receipt is suppressed on this path, because two emails about one event reads as a
 * mistake and either one alone leaves a question open.
 *
 * `closureReason` is ADMIN-SUPPLIED FREE TEXT and reaches a fan verbatim. It is escaped by the
 * layout like every other interpolation; absent, no sentence about a reason is rendered at all
 * rather than a placeholder.
 */
export interface PledgePledgingClosedEmailContext extends PledgeEmailBaseContext {
  earmarkLabel: string;
  beneficiaryName: string;
  closureReason?: string | null;
}

export type PledgeEmailContext =
  | PledgeAffirmedEmailContext
  | PledgeRevokedEmailContext
  | PledgeRenewalReminderEmailContext
  | PledgeExpiredEmailContext
  | PledgePreChargeNoticeEmailContext
  | PledgeChargeSucceededEmailContext
  | PledgeChargeFailedEmailContext
  | PledgePledgingClosedEmailContext;

/**
 * A registry entry. `version` is stamped onto the row so a future edit to the wording is
 * distinguishable from the wording a fan actually received, which is the whole point of
 * storing rendered content rather than re-rendering it.
 *
 * Bump it whenever the SENTENCES change. Do not bump it for markup-only changes that leave
 * `text` byte-identical, or the version stops meaning "different words".
 */
export interface PledgeEmailTemplate<TCtx = never> {
  templateKey: string;
  version: string;
  render: (ctx: TCtx) => RenderedPledgeEmail;
}
