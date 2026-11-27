import type Stripe from "stripe";
import { eq, or } from "drizzle-orm";
import { podcastPledges } from "@/db/schema";
import type { Db } from "@/db/client";
import type { ConditionalPledgeStatus, PledgeStatus } from "@/interfaces/pledge";
import { NotificationType } from "@/interfaces/notification";
import { PLEDGE_DECLINE_GRACE_DAYS } from "@/lib/pledging/copy";
import { computeCureDeadline } from "@/lib/pledging/renewal";
import { formatConsentDate, formatConsentMoney } from "@/lib/pledging/shared";
import { getBaseUrl } from "@/utils/url-helpers";
import { iso } from "@/services/discovery/rows";
import { recordPledgeCommunicationSafely, resolvePledgeRecipient } from "../communications";
import type { PledgeRowData } from "../contract";
import { notifyPledgeBacker } from "../notifications";
import { snakeRow } from "../rows";

/** What every Stripe event handler takes: the verified event's object, its id, and the Stripe client for follow-up reads. */
export interface StripeEventContext {
  stripe: Stripe;
  stripeEventId: string;
}

/**
 * The pledge an event is about: by `metadata.pledge_id`, else by the intent id on any of its three
 * intent columns. More than one row on an intent is a state the database should not hold, and is
 * answered as no pledge (the event is then a no-op), as it always was.
 */
export async function getPledgeByMetadata(db: Db, pledgeId?: string | null, intentId?: string | null): Promise<PledgeRowData | null> {
  if (pledgeId) {
    const [row] = await db.select().from(podcastPledges).where(eq(podcastPledges.id, pledgeId)).limit(1);
    if (row) return snakeRow(podcastPledges, row) as PledgeRowData;
  }
  if (!intentId) return null;
  const rows = await db
    .select()
    .from(podcastPledges)
    .where(or(eq(podcastPledges.immediatePaymentIntentId, intentId), eq(podcastPledges.conditionalPaymentIntentId, intentId), eq(podcastPledges.stripeSetupIntentId, intentId)))
    .limit(2);
  return rows.length === 1 ? (snakeRow(podcastPledges, rows[0]) as PledgeRowData) : null;
}

/**
 * D1 guarantees every new pledge is 0 now / 100 later, so a row with no conditional portion can only
 * be a pre-D1 pure send-now pledge; confirming one writes (confirmed, 'none'), which the pair CHECK
 * does not admit (a 23514 Stripe would retry forever). The money is recorded either way.
 */
export const hasConditionalPortion = (pledge: Record<string, unknown>) => ((pledge.send_later_amount_cents as number | null) ?? 0) > 0;

/**
 * A pledge is armed exactly once, out of its draft state: (confirmed, active) is a LEGAL pair from
 * anywhere, so writing it over a settled pledge raises nothing and quietly REVIVES it. The event
 * dedupe cannot help (the row moves before the event insert), hence a state check.
 */
export const isUnarmedDraft = (pledge: Record<string, unknown>) => pledge.status === "pending" && ((pledge.conditional_status as string | null) ?? "none") === "none";

/** "Later charge of $X is active until <date>." */
export const laterActiveDescription = (pledge: PledgeRowData) =>
  `Later charge of $${(((pledge.send_later_amount_cents as number | null) ?? 0) / 100).toLocaleString()} is active until ${new Date(iso(pledge.expires_at) ?? "").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.`;

/** The pair a refund lands a pledge on (computed, which is why its writer guards admissibility). */
export function getRefundedPledgeState(
  pledge: { status: PledgeStatus; conditional_status?: ConditionalPledgeStatus | null; send_later_amount_cents?: number | null; send_now_amount_cents?: number | null },
  refundedTransactionType: "send_now_charge" | "send_later_charge",
): { status: PledgeStatus; conditionalStatus: ConditionalPledgeStatus } {
  const hasLaterPortion = (pledge.send_later_amount_cents ?? 0) > 0;
  const current = pledge.conditional_status ?? "none";
  if (refundedTransactionType === "send_later_charge") {
    return { status: (pledge.send_now_amount_cents ?? 0) > 0 ? pledge.status : "refunded", conditionalStatus: "refunded" };
  }
  if (hasLaterPortion && ["active", "scheduled_for_charge", "failed"].includes(current)) return { status: "refunded", conditionalStatus: "canceled" };
  return { status: "refunded", conditionalStatus: hasLaterPortion ? current : "none" };
}

/**
 * THE CHARGE OUTCOME A BACKER IS TOLD ABOUT, on both branches: the outbox receipt (readable from the
 * dashboard even if delivery never happens) and the in-app row. NEVER THROWS: it runs after the
 * operative write on a webhook Stripe retries, so a failure here must not make Stripe redeliver a
 * charge already recorded. The decline's cure deadline is the ONE function the retry enforces
 * (`computeCureDeadline`), from the ROW's window (S23), so the email and the enforcement agree.
 */
export async function recordChargeOutcomeCommunications(db: Db, pledge: PledgeRowData, outcome: "succeeded" | "failed", input: { occurredAt: string; attemptKey?: string | null }): Promise<void> {
  try {
    // The `customer_email` fallback (I5): this carries the CHARGE OUTCOME, so a backer with no profile address must still hear it.
    const recipient = await resolvePledgeRecipient(db, (pledge.backer_id as string | null) ?? null, pledge.customer_email as string | null);
    const base = {
      recipientName: recipient.name,
      podcastName: (pledge.podcast_name_snapshot as string | null) ?? "the show",
      nomineeName: (pledge.guest_name_snapshot as string | null) ?? null,
      managePledgeUrl: `${getBaseUrl()}/pledges`,
      totalLabel: formatConsentMoney((pledge.total_amount_cents as number | null) ?? 0),
    };
    if (outcome === "succeeded") {
      await recordPledgeCommunicationSafely(db, {
        pledgeId: pledge.id,
        recipient,
        render: {
          kind: "pledge_charge_succeeded",
          ctx: {
            ...base,
            earmarkLabel: formatConsentMoney((pledge.earmark_cents as number | null) ?? 0),
            feeLabel: formatConsentMoney((pledge.fee_cents as number | null) ?? 0),
            beneficiaryName: (pledge.recipient_organization_name_snapshot as string | null) ?? "the chosen charity",
            chargedOnLabel: formatConsentDate(input.occurredAt),
          },
        },
      });
    } else {
      const { deadline } = computeCureDeadline({
        declinedAt: input.occurredAt,
        expiresAt: (pledge.expires_at as string | null) ?? new Date(new Date(input.occurredAt).getTime() + PLEDGE_DECLINE_GRACE_DAYS * 24 * 60 * 60 * 1000).toISOString(),
      });
      await recordPledgeCommunicationSafely(db, {
        pledgeId: pledge.id,
        // Keyed per attempt: a second decline is its own document, never a dedupe of the first.
        attemptKey: input.attemptKey ?? null,
        recipient,
        render: {
          kind: "pledge_charge_failed",
          ctx: {
            ...base,
            declinedOnLabel: formatConsentDate(input.occurredAt),
            cureDeadlineLabel: formatConsentDate(deadline),
            updateCardUrl: `${getBaseUrl()}/pledges/${pledge.id}/update-card`,
          },
        },
      });
    }
  } catch (error) {
    console.error("Charge outcome recorded but its receipt was not:", { pledgeId: pledge.id, error });
  }
  await notifyPledgeBacker(db, outcome === "succeeded" ? NotificationType.PLEDGE_CHARGED : NotificationType.PLEDGE_CHARGE_FAILED, {
    ...pledge,
    podcast_name_snapshot: (pledge.podcast_name_snapshot as string | null) ?? "the show",
  });
}
