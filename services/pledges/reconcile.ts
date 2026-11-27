import type Stripe from "stripe";
import { and, eq } from "drizzle-orm";
import { podcastPledges } from "@/db/schema";
import type { Db } from "@/db/client";
import type { ConditionalPledgeStatus, PledgeStatus } from "@/interfaces/pledge";
import { iso } from "@/services/discovery/rows";
import { listPledgeEvents } from "./contract";
import { insertPledgeEvent } from "./events";
import { refreshOrganizationTotals } from "./lifecycle";
import { finalizePledgeStatus } from "./pledgeState";
import { upsertPledgeTransaction } from "./transactions";

/**
 * S8: RECONCILE A PLEDGE STUCK AT `pending` against Stripe (the webhook never arrived: a delivery
 * failure, a signature mismatch, a deploy mid-flight). Reads the truth back off Stripe and applies
 * it, performing only writes the webhook would have performed, including the arm-once guard:
 * `(confirmed, active)` is legal from every state, so this is the other place that could revive a
 * settled pledge. `backerProfileId` is the ownership filter: a fan reconciles only their own pledge;
 * null (an admin) means "do not filter", never "no owner".
 */

export interface ReconciledPledge {
  status: PledgeStatus;
  conditional_status: ConditionalPledgeStatus | null;
}

const windowLabel = (expiresAt: string | null) =>
  new Date(iso(expiresAt) ?? "").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export async function reconcilePendingPledge(db: Db, stripe: Stripe, input: { pledgeId: string; backerProfileId?: string | null }): Promise<ReconciledPledge | null> {
  const { pledgeId } = input;
  const profileId = input.backerProfileId ?? null;
  const owned = and(eq(podcastPledges.id, pledgeId), profileId ? eq(podcastPledges.backerId, profileId) : undefined);

  const [pledge] = await db
    .select({
      id: podcastPledges.id,
      status: podcastPledges.status,
      conditionalStatus: podcastPledges.conditionalStatus,
      sendNowAmountCents: podcastPledges.sendNowAmountCents,
      sendLaterAmountCents: podcastPledges.sendLaterAmountCents,
      expiresAt: podcastPledges.expiresAt,
      recipientOrganizationId: podcastPledges.recipientOrganizationId,
      immediatePaymentIntentId: podcastPledges.immediatePaymentIntentId,
      stripeSetupIntentId: podcastPledges.stripeSetupIntentId,
    })
    .from(podcastPledges)
    .where(owned)
    .limit(1);

  const asRead = (p: typeof pledge): ReconciledPledge => ({ status: p.status as PledgeStatus, conditional_status: (p.conditionalStatus as ConditionalPledgeStatus | null) ?? null });
  if (!pledge) return null;
  if (pledge.status !== "pending") return asRead(pledge);

  const existingEvents = await listPledgeEvents(db, pledgeId);
  const hasEvent = (type: string) => existingEvents.some((event) => event.event_type === type);
  const laterCents = pledge.sendLaterAmountCents ?? 0;

  if (pledge.immediatePaymentIntentId) {
    const paymentIntent = await stripe.paymentIntents.retrieve(pledge.immediatePaymentIntentId);
    if (paymentIntent.status === "succeeded") {
      const nowCents = pledge.sendNowAmountCents ?? paymentIntent.amount;
      await upsertPledgeTransaction(db, {
        pledgeId: pledge.id,
        transactionType: "send_now_charge",
        amountCents: nowCents,
        status: "succeeded",
        stripePaymentIntentId: paymentIntent.id,
      });

      if (laterCents <= 0) {
        // (confirmed, 'none') has no legal pair: the row is left alone and the anomaly recorded
        // with its observed pair, so it is listable by construction and self-heals once resolved.
        if (!hasEvent("send_now_charge_succeeded")) {
          await insertPledgeEvent(db, {
            pledgeId: pledge.id,
            eventType: "send_now_charge_succeeded",
            description:
              "Send-now payment succeeded at Stripe, but this pledge has no conditional portion, " +
              "so its status was left unchanged. This pledge needs reconciliation.",
            payload: {
              pledge_state_write_skipped: true,
              reason: "pure_send_now_shape_has_no_legal_confirmed_pair",
              observed_status: pledge.status ?? null,
              observed_conditional_status: pledge.conditionalStatus ?? null,
              send_now_amount_cents: nowCents,
              send_later_amount_cents: laterCents,
              stripe_payment_intent_id: paymentIntent.id,
            },
          });
        }
        return asRead(pledge);
      }

      await finalizePledgeStatus(db, pledge.id, {
        status: "confirmed",
        conditionalStatus: "active",
        immediatePaymentIntentId: paymentIntent.id,
        stripePaymentMethodId: typeof paymentIntent.payment_method === "string" ? paymentIntent.payment_method : null,
        latestErrorMessage: null,
      });

      if (!hasEvent("send_now_charge_succeeded")) {
        await insertPledgeEvent(db, {
          pledgeId: pledge.id,
          eventType: "send_now_charge_succeeded",
          description: `Sent $${(nowCents / 100).toLocaleString()} now to show support.`,
        });
      }
      if (laterCents > 0 && !hasEvent("later_portion_activated")) {
        await insertPledgeEvent(db, {
          pledgeId: pledge.id,
          eventType: "later_portion_activated",
          description: `Later charge of $${(laterCents / 100).toLocaleString()} is active until ${windowLabel(pledge.expiresAt)}.`,
        });
      }
      await refreshOrganizationTotals(db, pledge.recipientOrganizationId ? [pledge.recipientOrganizationId] : null);
    }
  } else if (pledge.stripeSetupIntentId) {
    const setupIntent = await stripe.setupIntents.retrieve(pledge.stripeSetupIntentId);
    if (setupIntent.status === "succeeded") {
      // The arm-once rule as the webhook's twin; it must not depend on its caller's early return.
      if (pledge.status !== "pending" || (pledge.conditionalStatus ?? "none") !== "none") {
        if (!hasEvent("later_portion_activated")) {
          await insertPledgeEvent(db, {
            pledgeId: pledge.id,
            eventType: "later_portion_activated",
            description: "Ignored a succeeded setup intent: this pledge has already settled, so arming it again would revive it.",
            payload: {
              ignored: true,
              reason: "pledge_is_not_an_unarmed_draft",
              observed_status: pledge.status ?? null,
              observed_conditional_status: pledge.conditionalStatus ?? null,
              stripe_setup_intent_id: setupIntent.id,
            },
          });
        }
        return asRead(pledge);
      }

      await finalizePledgeStatus(db, pledge.id, {
        status: "confirmed",
        conditionalStatus: "active",
        stripeSetupIntentId: setupIntent.id,
        stripePaymentMethodId: typeof setupIntent.payment_method === "string" ? setupIntent.payment_method : null,
        latestErrorMessage: null,
      });
      if (!hasEvent("later_portion_activated")) {
        await insertPledgeEvent(db, {
          pledgeId: pledge.id,
          eventType: "later_portion_activated",
          description: `Later charge of $${(laterCents / 100).toLocaleString()} is active until ${windowLabel(pledge.expiresAt)}.`,
        });
      }
    }
  }

  const [refreshed] = await db.select({ status: podcastPledges.status, conditionalStatus: podcastPledges.conditionalStatus }).from(podcastPledges).where(owned).limit(1);
  return refreshed ? { status: refreshed.status as PledgeStatus, conditional_status: (refreshed.conditionalStatus as ConditionalPledgeStatus | null) ?? null } : asRead(pledge);
}
