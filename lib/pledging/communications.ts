import { createHash } from "crypto";
import type { PledgeCommunicationKind } from "@/interfaces/pledge";
import type { PledgeCommunicationRenderInput } from "@/lib/pledging/emails";
import type {
  PledgeAffirmedEmailContext,
  PledgeRenewalReminderEmailContext,
  PledgeRevokedEmailContext,
} from "@/lib/pledging/emails/types";
import {
  PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS,
  isPledgeRenewalReminderOffset,
  pledgeRenewalReminderOffsetLabel,
} from "@/lib/pledging/copy";
import {
  computePledgeEarmarkCents,
  estimatePledgeFeeCents,
  formatConsentDate,
  formatConsentMoney,
} from "@/lib/pledging/shared";

/**
 * THE COMMUNICATIONS OUTBOX (D10).
 *
 * One INSERT is BOTH the receipt and the delivery intent. That is the transactional-outbox
 * property and it is the whole design: two tables would mean two writes and therefore two
 * half-states (a receipt with no delivery intent, a delivery with no receipt), each needing
 * its own reconcile. Here the act of recording what a fan was told and the act of scheduling
 * its delivery are the same statement.
 *
 * Rendering happens HERE, at enqueue time, never at send time. D10 says "stored rendered
 * content", and content that is stored has to be rendered before storage. It is also the
 * only way the copy stays DRY: `lib/pledging/copy.ts` is a Next module and the Deno drainer
 * cannot import it. The drainer therefore sends the subject and bodies sitting in the row
 * and composes nothing, which is what makes "which exact words did this fan receive"
 * answerable forever.
 *
 * PR #1682 is the counterexample on both counts: its expiry body was re-typed in PL/pgSQL
 * and its reminder body re-typed in Deno, each with its own hand-rolled escaper, each
 * self-documented as needing to stay in sync with the TypeScript renderer it duplicated.
 * Both TypeScript renderers became dead code, and nobody could say afterwards which wording
 * any given fan received.
 */

const UNIQUE_VIOLATION = "23505";

/** The one table literal, so `mocks/demo` coverage scanning can see it. */
const TABLE = "podcast_pledge_communications";

export interface PledgeCommunicationRecipient {
  /**
   * Null is a legitimate, RECORDED outcome, not an error: the row is written `suppressed`
   * with a reason rather than skipped. See `SUPPRESSION_NO_EMAIL`.
   */
  email: string | null;
  name: string | null;
  profileId: string | null;
}

export interface EnqueuePledgeCommunicationInput {
  pledgeId: string;
  /** Which consent this speaks for, when it speaks for one. Also keys the affirmation's idempotency. */
  consentId?: string | null;
  /**
   * Which of the three renewal reminders this is, in days before `expires_at`. Required for
   * `pledge_renewal_reminder` and meaningless elsewhere; see `buildIdempotencyKey`.
   */
  reminderOffsetDays?: number | null;
  /** The charge attempt a `pledge_charge_failed` notice speaks for. */
  attemptKey?: string | null;
  /**
   * When this row becomes due. Absent means NOW, which is the column's own default and what
   * every event-triggered kind wants.
   *
   * A FUTURE value is how the three renewal reminders and the expiry notice work at all, and
   * it needs no scheduler: the drainer's due predicate is
   * `status = 'pending' AND next_attempt_at <= NOW()`, so a future-dated pending row sits
   * dormant and then sends itself. The cost is that its content is frozen early, which is why
   * a dormant row's `render_snapshot` may carry only pledge-intrinsic facts and never an
   * aggregate like the pot total (see `assertReminderContextIsPledgeIntrinsic`).
   */
  dueAt?: string | null;
  recipient: PledgeCommunicationRecipient;
  render: PledgeCommunicationRenderInput;
}

export type EnqueuePledgeCommunicationResult =
  /** A row exists and is due for delivery. */
  | { status: "enqueued"; communicationId: string; deduped: false }
  /** A row already existed for this exact event. The winner is returned, nothing was written. */
  | { status: "deduped"; communicationId: string; deduped: true }
  /** A row exists and will never be dispatched. Readable on the dashboard, with its reason. */
  | { status: "suppressed"; communicationId: string; deduped: boolean; suppressionReason: string }
  /**
   * The switch is off. No row, and `communicationId` is null.
   *
   * A deviation from the contract's flat `{communicationId: string, deduped: boolean}`,
   * declared rather than fudged: the alternatives were throwing (which would make an
   * intentional configuration state indistinguishable from a failure, and the caller must
   * not treat it as one) or fabricating an id for a row that does not exist. A discriminated
   * union makes the caller handle it; the two contract fields keep their names and meanings.
   */
  | { status: "disabled"; communicationId: null; deduped: false };

export const SUPPRESSION_NO_EMAIL = "no_recipient_email";

/**
 * Idempotency keys, and they are deterministic from the EVENT, never from a clock.
 *
 * A key containing a timestamp is not an idempotency key: a retried request mints a new
 * one and the fan gets a second receipt for one affirmation.
 *
 * EVERY KIND NAMES ITS OWN SOURCE, and the flat `${kind}:${pledgeId}` default is gone (P4).
 * That default was right for the two kinds P3 shipped and wrong for four of the six declared
 * after them, in a way nothing could see: one pledge's three renewal reminders resolved to
 * ONE key, so the first inserted and the other two collided, were read back, and were
 * reported `deduped` — which this module's contract treats as success. A fan would get the
 * T-14 notice and nothing else, the dashboard would show one row where three were promised,
 * and no failure would surface anywhere. `pledge_charge_failed` had the same shape across
 * attempts. So the rule is now stated per kind and a missing discriminator THROWS rather than
 * falling back to a key that collides.
 *
 *  - affirmation: keyed by CONSENT id. One receipt per affirmation, which is exactly right
 *    for D6's renewal — a renewal writes a new consent row, so it legitimately earns a new
 *    receipt, while a double-submitted confirm of the same consent cannot.
 *  - renewal reminder: keyed by CONSENT id AND the offset. The consent id carries the same
 *    property as the affirmation (a renewal earns a fresh set, a replay does not) and the
 *    offset separates the three rows a single affirmation schedules.
 *  - lapse notice: keyed by CONSENT id, and it belongs with the reminders rather than with the
 *    once-per-pledge kinds below. See the case for the silent failure that keying it by pledge
 *    produced.
 *  - failed charge: keyed by ATTEMPT key, which is already a per-attempt UUID. A pledge can
 *    legitimately be attempted more than once, and the second decline notice is the one
 *    telling a fan their cure did not work.
 *  - revocation, pre-charge notice, successful charge, admin close: keyed by PLEDGE id. Each
 *    happens at most once per pledge, so a replayed request collides by construction.
 */
export function buildIdempotencyKey(
  kind: PledgeCommunicationKind,
  input: {
    pledgeId: string;
    consentId?: string | null;
    /** One of `PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS`. Required for a renewal reminder. */
    reminderOffsetDays?: number | null;
    /** `podcast_pledge_charge_attempts.attempt_key`. Required for a failed-charge notice. */
    attemptKey?: string | null;
  }
): string {
  switch (kind) {
    case "pledge_affirmed": {
      if (!input.consentId) {
        throw new Error("A pledge_affirmed communication needs the consent it speaks for");
      }
      return `pledge_affirmed:${input.consentId}`;
    }

    case "pledge_renewal_reminder": {
      if (!input.consentId) {
        throw new Error("A pledge_renewal_reminder needs the consent whose window it speaks for");
      }
      const offsetDays = input.reminderOffsetDays;
      // An off-schedule offset is refused rather than keyed. `…:t21` would insert cleanly,
      // send a reminder nobody scheduled, and be indistinguishable from the three rows that
      // were supposed to exist.
      if (offsetDays == null || !isPledgeRenewalReminderOffset(offsetDays)) {
        throw new Error(
          `A pledge_renewal_reminder needs one of the scheduled reminder offsets (${PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS.join(", ")} days), got ${String(offsetDays)}`
        );
      }
      return `pledge_renewal_reminder:${input.consentId}:${pledgeRenewalReminderOffsetLabel(offsetDays)}`;
    }

    case "pledge_charge_failed": {
      if (!input.attemptKey) {
        throw new Error("A pledge_charge_failed notice needs the charge attempt it speaks for");
      }
      return `pledge_charge_failed:${input.attemptKey}`;
    }

    /**
     * THE LAPSE NOTICE KEYS ON THE CONSENT, for the same reason the reminders do, and keying it on
     * the pledge was a silent failure rather than a style choice.
     *
     * It is enqueued at affirmation as a DORMANT row alongside the three reminders, so a renewal
     * cancels it and schedules a replacement. Keyed by PLEDGE, that replacement collides (23505)
     * with the CANCELED first-generation row, `enqueuePledgeCommunication` reads the winner back and
     * reports `deduped`, and both `schedulePledgeWindowCommunications` and the renewal route treat
     * that as success. So a renewed pledge that later lapsed would tell its backer NOTHING, and a
     * reactivated pledge could never get a lapse notice at all, because the first generation's row
     * had already been SENT and is terminal. Keyed by CONSENT, each generation earns its own row by
     * construction, which is precisely the property that already made the reminders work.
     */
    case "pledge_expired": {
      if (!input.consentId) {
        throw new Error("A pledge_expired notice needs the consent whose window it speaks for");
      }
      return `pledge_expired:${input.consentId}`;
    }

    case "pledge_revoked":
    case "pledge_pre_charge_notice":
    case "pledge_charge_succeeded":
    case "pledge_pledging_closed":
      return `${kind}:${input.pledgeId}`;

    default: {
      // A kind added to the union without a rule above is a COMPILE error here, which is the
      // point: the previous shape absorbed new kinds silently.
      const exhaustive: never = kind;
      throw new Error(`No idempotency rule for pledge communication kind "${String(exhaustive)}"`);
    }
  }
}

/**
 * JSON with object keys sorted, recursively.
 *
 * `content_hash` is computed independently by this module and by Track A's pgTAP suite, so
 * the preimage has to be byte-identical from both sides. `JSON.stringify` preserves
 * insertion order, which means two objects carrying the same facts in a different order
 * would hash differently and a legitimate row would look tampered with.
 *
 * ARRAY ORDER IS PRESERVED, deliberately: an array's order is data (the order of blocks in
 * a body), not an artifact of how the object was built.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;

  const entries = Object.entries(value as Record<string, unknown>)
    // `undefined` is dropped by JSON.stringify, so dropping it here keeps the two in step.
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export interface ContentHashInput {
  kind: string;
  templateKey: string;
  templateVersion: string;
  recipientEmail: string | null;
  subject: string;
  bodyText: string;
  bodyHtml: string;
  renderSnapshot: Record<string, unknown>;
  consentId: string | null;
}

/**
 * The content hash (R2), over a preimage FIXED IN THE SHARED CONTRACT so this module and
 * Track A's pgTAP derive the same bytes.
 *
 * Same discipline as `hashConsentText`, and for the same reason: a receipt is dispute
 * evidence, and evidence that cannot be shown to be unaltered is weaker evidence. It is
 * NOT NULL and it cannot be added retroactively for rows already written, which is the
 * whole reason it lands in the phase that creates the table rather than a later one.
 *
 * It covers exactly the frozen content columns — the ones Track A's `PLD03` trigger
 * refuses to change. Delivery columns are excluded because they are supposed to mutate;
 * hashing them would make every send attempt look like tampering.
 */
export function computeCommunicationContentHash(input: ContentHashInput): string {
  const preimage = [
    input.kind,
    input.templateKey,
    input.templateVersion,
    input.recipientEmail ?? "",
    input.subject,
    input.bodyText,
    input.bodyHtml,
    canonicalJson(input.renderSnapshot),
    input.consentId ?? "",
  ].join("\n");

  return createHash("sha256").update(preimage).digest("hex");
}

/**
 * The pledge columns a receipt is composed from. A structural subset rather than the full
 * row type, so a caller can pass whatever it already read.
 */
export interface PledgeReceiptRow {
  total_amount_cents?: number | null;
  earmark_cents?: number | null;
  fee_cents?: number | null;
  recipient_organization_name_snapshot?: string | null;
  podcast_name_snapshot?: string | null;
  guest_name_snapshot?: string | null;
  expires_at?: string | null;
  cancelled_at?: string | null;
}

export interface ReceiptContextOptions {
  recipientName?: string | null;
  /** Absolute. Built by the caller from `getBaseUrl()`, because a renderer must not read env. */
  managePledgeUrl: string;
}

/**
 * THE ONE PLACE A RECEIPT'S MONEY AND DATES ARE FORMATTED (R7).
 *
 * Renderers take pre-formatted labels and cannot format anything themselves, and these two
 * builders are the only callers that format on a receipt's behalf. That is what keeps a
 * receipt's stated deadline byte-identical to the hashed consent's: both go through
 * `formatConsentDate` (UTC-pinned), never `formatDate` (reader's timezone). A receipt and
 * the consent it cites disagreeing about a deadline, in writing, is the failure this
 * arrangement exists to make impossible. Money likewise goes through `formatConsentMoney`,
 * which always renders two decimals — `formatCents` renders 50 cents as "$0.5".
 *
 * A missing beneficiary or expiry THROWS rather than rendering a placeholder. "Earmarked
 * for undefined" on a financial record is worse than no record, and the caller surfaces
 * the failure per the enqueue-failure rule.
 */
export function buildAffirmedReceiptContext(
  row: PledgeReceiptRow,
  options: ReceiptContextOptions
): PledgeAffirmedEmailContext {
  const totalAmountCents = row.total_amount_cents ?? 0;
  const feeCents = row.fee_cents ?? estimatePledgeFeeCents(totalAmountCents);
  const beneficiaryName = row.recipient_organization_name_snapshot;
  const expiresAt = row.expires_at;

  if (!beneficiaryName) {
    throw new Error("Pledge has no recipient organization snapshot, so a receipt cannot name it");
  }
  if (!expiresAt) {
    throw new Error("Pledge has no expiry, so a receipt cannot state the charge window");
  }

  return {
    recipientName: options.recipientName ?? null,
    podcastName: row.podcast_name_snapshot ?? "this podcast",
    nomineeName: row.guest_name_snapshot ?? null,
    managePledgeUrl: options.managePledgeUrl,
    totalLabel: formatConsentMoney(totalAmountCents),
    // Derived for a row written before the column existed: the earmark IS total - fee (D3).
    earmarkLabel: formatConsentMoney(
      row.earmark_cents ?? computePledgeEarmarkCents(totalAmountCents, feeCents)
    ),
    feeLabel: formatConsentMoney(feeCents),
    beneficiaryName,
    expiryLabel: formatConsentDate(expiresAt),
  };
}

/**
 * DELIBERATELY MORE FORGIVING THAN THE AFFIRMATION BUILDER, in both places it differs.
 *
 * The asymmetry is about what a missing fact costs. An affirmation receipt IS the record of
 * what a backer agreed to, so a wrong or placeholder breakdown is worse than no receipt and
 * the builder refuses. A revocation confirmation carries one fact that matters — nothing was
 * charged — and that fact does not depend on knowing the charity, or on the arithmetic
 * being derivable. Losing the whole confirmation over either would be the larger harm.
 *
 * So the beneficiary falls back to a neutral phrase, and the earmark is CLAMPED rather than
 * derived through `computePledgeEarmarkCents`, which throws when a fee exceeds its total.
 * That is not hypothetical: `estimatePledgeFeeCents` has a 50c floor, so a row with a zero
 * or absent total produces a fee larger than the pledge and the derivation throws. A real
 * pledge cannot be below $1 (O1), but a degenerate row must not be able to swallow a
 * revocation confirmation, and this route's own suite hit exactly that.
 */
export function buildRevokedReceiptContext(
  row: PledgeReceiptRow,
  options: ReceiptContextOptions & { revokedAt: string }
): PledgeRevokedEmailContext {
  const totalAmountCents = row.total_amount_cents ?? 0;
  const feeCents = row.fee_cents ?? estimatePledgeFeeCents(totalAmountCents);
  const earmarkCents = row.earmark_cents ?? Math.max(0, totalAmountCents - feeCents);

  return {
    recipientName: options.recipientName ?? null,
    podcastName: row.podcast_name_snapshot ?? "this podcast",
    nomineeName: row.guest_name_snapshot ?? null,
    managePledgeUrl: options.managePledgeUrl,
    totalLabel: formatConsentMoney(totalAmountCents),
    earmarkLabel: formatConsentMoney(earmarkCents),
    beneficiaryName: row.recipient_organization_name_snapshot ?? "the chosen organization",
    revokedOnLabel: formatConsentDate(options.revokedAt),
  };
}

/**
 * The renewal reminder's context, and the LAPSE notice's, which carry the same facts.
 *
 * Both are built at affirmation and frozen onto dormant rows, so they may state only what the
 * consent froze at that instant. See `assertReminderContextIsPledgeIntrinsic` for the guard and
 * why a convention was not enough.
 */
export function buildWindowReceiptContext(
  row: PledgeReceiptRow,
  options: ReceiptContextOptions
): PledgeRenewalReminderEmailContext {
  const totalAmountCents = row.total_amount_cents ?? 0;
  const feeCents = row.fee_cents ?? estimatePledgeFeeCents(totalAmountCents);
  const beneficiaryName = row.recipient_organization_name_snapshot;
  const expiresAt = row.expires_at;

  // Same refusal as the affirmation receipt, for the same reason: "Earmarked for undefined" on a
  // document about money is worse than no document. A reminder with no deadline would be worse
  // still, because the deadline IS the reminder.
  if (!beneficiaryName) {
    throw new Error("Pledge has no recipient organization snapshot, so a reminder cannot name it");
  }
  if (!expiresAt) {
    throw new Error("Pledge has no expiry, so a reminder cannot state the window");
  }

  return {
    recipientName: options.recipientName ?? null,
    podcastName: row.podcast_name_snapshot ?? "this podcast",
    nomineeName: row.guest_name_snapshot ?? null,
    managePledgeUrl: options.managePledgeUrl,
    totalLabel: formatConsentMoney(totalAmountCents),
    earmarkLabel: formatConsentMoney(
      row.earmark_cents ?? computePledgeEarmarkCents(totalAmountCents, feeCents)
    ),
    beneficiaryName,
    expiryLabel: formatConsentDate(expiresAt),
  };
}

/**
 * The keys a DORMANT row's context may carry, and the guard that enforces it.
 *
 * A reminder is rendered at affirmation and read up to 90 days later, so its content can only be
 * as true as the facts in it are STABLE. Every key below is fixed for the life of a consent:
 * change any of them and the change is either a material redraft or a renewal, both of which
 * cancel these rows and enqueue a fresh set. An aggregate is the opposite — the pot total and the
 * backer count move every time anyone else acts, so a frozen one is wrong by an unbounded amount,
 * and a wrong number in a money email is a false statement rather than stale decoration.
 *
 * A RUNTIME GUARD RATHER THAN A CONVENTION, because the type system cannot hold this line: every
 * context in this family is a bag of pre-formatted strings, so an extra `potTotalLabel` is
 * structurally assignable and a comment asking nobody to add one is exactly what a comment cannot
 * enforce. This throws instead, before a row is written.
 */
const PLEDGE_INTRINSIC_CONTEXT_KEYS: ReadonlySet<string> = new Set([
  "recipientName",
  "podcastName",
  "nomineeName",
  "managePledgeUrl",
  "totalLabel",
  "earmarkLabel",
  "beneficiaryName",
  "expiryLabel",
]);

export function assertReminderContextIsPledgeIntrinsic(ctx: Record<string, unknown>): void {
  const foreign = Object.keys(ctx).filter((key) => !PLEDGE_INTRINSIC_CONTEXT_KEYS.has(key));

  if (foreign.length > 0) {
    throw new Error(
      `A dormant pledge communication may carry only pledge-intrinsic facts, and these are not: ${foreign.join(", ")}. A value that changes after the row is written would be frozen wrong for up to 90 days.`
    );
  }
}

/** What one scheduled row did. `skipped_past_due` is a normal outcome, not a failure. */
export type ScheduledCommunicationOutcome = PledgeCommunicationOutcome | "skipped_past_due";

export interface ScheduledCommunication {
  kind: "pledge_renewal_reminder" | "pledge_expired";
  /**
   * Days BEFORE `expires_at`, so a positive number is earlier.
   *
   * The lapse notice carries a small NEGATIVE fractional offset
   * (`-PLEDGE_LAPSE_NOTICE_MARGIN_DAYS`), because it fires just AFTER the deadline rather than on
   * it: at exactly `expires_at` it races an episode confirmed in the window's final seconds and the
   * expiry sweeper itself, and either makes its one sentence false. This comment said "zero, which
   * fires AT the deadline" until that margin was added.
   */
  offsetDays: number;
  /** When the row becomes due. Null when it was skipped. */
  dueAt: string | null;
  outcome: ScheduledCommunicationOutcome;
}

export interface SchedulePledgeWindowInput {
  pledgeId: string;
  /** The consent these rows speak for. It keys them, so a renewal earns a fresh set. */
  consentId: string;
  recipient: PledgeCommunicationRecipient;
  row: PledgeReceiptRow;
  managePledgeUrl: string;
  /**
   * The affirmation instant, PASSED IN. Not read from a clock here, so the caller's `now` and
   * the consent row's `confirmed_at` are the same instant and a test can drive both.
   */
  affirmedAt: string;
}

/** What the caller reports. `failed` is the only value that changes what a fan is told. */
export type PledgeCommunicationOutcome = EnqueuePledgeCommunicationResult["status"] | "failed";

