import type Stripe from "stripe";
import { and, eq, inArray } from "drizzle-orm";
import { podcastPledges as pp } from "@/db/schema";
import type { Db } from "@/db/client";
import { NotificationType } from "@/interfaces/notification";
import { insertPledgeEvent } from "../events";
import { notifyPledgeBacker } from "../notifications";
import { nowIso, snakeRow } from "../rows";
import type { StripeEventContext } from "./shared";

/**
 * R3: A CARD-BRAND CHANGE VOIDS THE CARDHOLDER AGREEMENT for merchant-initiated transactions
 * (Stripe: after a brand change "you can't charge it for any MITs until you get a new cardholder
 * agreement"). Takes the WHOLE event: the change is visible only in `previous_attributes`. Only a
 * BRAND change counts (an expiry or last4 update is what the card updater is for). It never claims
 * the card stopped working: the fan is asked to re-affirm and the claim refuses until they do. One
 * pledge's failed flag is logged and skipped, never thrown (Stripe would re-flag every other pledge).
 */
export async function handlePaymentMethodUpdated(db: Db, { event }: Pick<StripeEventContext, "stripeEventId"> & { event: Stripe.Event }): Promise<void> {
  const paymentMethod = event.data.object as Stripe.PaymentMethod;
  const previous = (event.data.previous_attributes ?? {}) as { card?: { brand?: string } };
  const previousBrand = previous.card?.brand ?? null;
  const currentBrand = paymentMethod.card?.brand ?? null;
  if (!previousBrand || !currentBrand || previousBrand === currentBrand) return;

  const affected = await db
    .select()
    .from(pp)
    .where(and(eq(pp.stripePaymentMethodId, paymentMethod.id), eq(pp.status, "confirmed"), inArray(pp.conditionalStatus, ["active", "scheduled_for_charge", "failed"])));

  for (const row of affected) {
    // Already flagged: nothing to say twice (a second brand change is a genuinely different event).
    if (row.reaffirmationRequiredAt) continue;
    const now = nowIso();
    try {
      await db.update(pp).set({ reaffirmationRequiredAt: now, reaffirmationReason: "card_brand_changed", updatedAt: now }).where(eq(pp.id, row.id));
    } catch (flagError) {
      console.error("Could not flag a pledge for re-affirmation after a card brand change:", { pledgeId: row.id, error: flagError });
      continue;
    }
    await insertPledgeEvent(db, {
      pledgeId: row.id,
      eventType: "reaffirmation_required",
      description: "The saved card changed brand, so this pledge needs the backer to confirm it again before it can be charged.",
      payload: { reason: "card_brand_changed", previous_brand: previousBrand, current_brand: currentBrand, stripe_event_id: event.id, stripe_payment_method_id: paymentMethod.id },
    });
    // ══ THE FLAG IS SET, SO THE PLEDGE IS UNCHARGEABLE. ══ The fan has to be told; best-effort, per pledge.
    const pledge = snakeRow(pp, row) as Parameters<typeof notifyPledgeBacker>[2];
    await notifyPledgeBacker(db, NotificationType.PLEDGE_REAFFIRMATION_REQUIRED, { ...pledge, podcast_name_snapshot: (pledge.podcast_name_snapshot as string | null) ?? "the show" });
  }
}
