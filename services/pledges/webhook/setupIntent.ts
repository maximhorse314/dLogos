import type Stripe from "stripe";
import { eq } from "drizzle-orm";
import { podcastPledges } from "@/db/schema";
import type { Db } from "@/db/client";
import type { PledgeRowData } from "../contract";
import { insertPledgeEvent } from "../events";
import { finalizePledgeStatus, recordPledgeArmingRefusal } from "../pledgeState";
import { nowIso } from "../rows";
import { getPledgeByMetadata, isUnarmedDraft, laterActiveDescription, type StripeEventContext } from "./shared";

/**
 * O2: India-issued cards cannot make a conditional pledge (a bare SetupIntent registers no
 * e-mandate, so the off-session charge is declined by rule). ARMING TIME is the earliest this is
 * knowable: the card's issuing country arrives with the payment method. Mandate registration is
 * deliberately not built in v1.
 */
const UNSUPPORTED_CARD_COUNTRIES = ["IN"];

export const CARD_COUNTRY_UNSUPPORTED_MESSAGE =
  "Cards issued in India cannot make conditional pledges yet. Nothing was charged. You can pledge with a card issued elsewhere.";

/** The card's issuing country, or null when it cannot be told (arm normally: unknown is not evidence). */
async function setupIntentCardCountry(stripe: Stripe, setupIntent: Stripe.SetupIntent): Promise<string | null> {
  const paymentMethod = setupIntent.payment_method;
  try {
    if (paymentMethod && typeof paymentMethod !== "string") return paymentMethod.card?.country ?? null;
    if (typeof paymentMethod === "string") return (await stripe.paymentMethods.retrieve(paymentMethod)).card?.country ?? null;
  } catch (error) {
    console.error("Could not read the card country for a pledge setup intent:", { setupIntentId: setupIntent.id, error });
  }
  return null;
}

/**
 * A REPLACEMENT CARD ARRIVING (`flow_phase: card_replacement`, minted by the card-update screen so
 * the arming guard never mistakes it for an arming event). Only a pledge that can use a card gets it
 * (an honesty gate: the claim refuses a settled pledge anyway). THE RE-AFFIRMATION FLAG IS NOT
 * CLEARED HERE (R3): a card arriving is not a fan agreeing to anything; `reaffirmPledge` is the only
 * clearer. Counsel's open question, recorded verbatim: "The relaxation may well be the right answer
 * — a fresh `usage: \"off_session\"` SetupIntent arguably collects a new cardholder agreement for the
 * new instrument — but that is the open counsel question, and it cannot ship as an undeclared
 * deviation with the comments describing the other side." A failed write is recorded, never thrown
 * (redelivery cannot fix a rejected write).
 */
async function cardReplacementSucceeded(db: Db, setupIntent: Stripe.SetupIntent, stripeEventId: string) {
  const metadata = setupIntent.metadata || {};
  const pledge = await getPledgeByMetadata(db, metadata.pledge_id, setupIntent.id);
  if (!pledge) return;
  const paymentMethodId = typeof setupIntent.payment_method === "string" ? setupIntent.payment_method : setupIntent.payment_method?.id ?? null;

  if (!paymentMethodId) {
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "later_portion_activated",
      description: "A replacement card setup succeeded at Stripe but carried no payment method, so this pledge still holds its previous card. This pledge needs reconciliation.",
      payload: { pledge_state_write_skipped: true, reason: "card_replacement_without_payment_method", observed_status: pledge.status ?? null, observed_conditional_status: pledge.conditional_status ?? null, stripe_event_id: stripeEventId, stripe_setup_intent_id: setupIntent.id },
    });
    return;
  }

  const replaceable = pledge.status === "confirmed" && ["active", "scheduled_for_charge", "failed"].includes((pledge.conditional_status as string | null) ?? "none");
  if (!replaceable) {
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "later_portion_activated",
      description: "A replacement card was saved at Stripe for a pledge that can no longer use one, so this pledge was left unchanged.",
      payload: { ignored: true, reason: "card_replacement_on_unreplaceable_pledge", observed_status: pledge.status ?? null, observed_conditional_status: pledge.conditional_status ?? null, stripe_event_id: stripeEventId, stripe_setup_intent_id: setupIntent.id, stripe_payment_method_id: paymentMethodId },
    });
    return;
  }

  try {
    // The previous decline is no longer the current state of affairs: its message goes.
    await db.update(podcastPledges).set({ stripePaymentMethodId: paymentMethodId, latestErrorMessage: null, updatedAt: nowIso() }).where(eq(podcastPledges.id, pledge.id));
  } catch (error) {
    console.error("Card replacement succeeded at Stripe but the pledge write failed:", { pledgeId: pledge.id, error });
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "later_portion_activated",
      description: "A replacement card was saved at Stripe but could not be recorded against this pledge. This pledge needs reconciliation.",
      payload: { pledge_state_write_skipped: true, reason: "card_replacement_write_failed", observed_status: pledge.status ?? null, observed_conditional_status: pledge.conditional_status ?? null, stripe_event_id: stripeEventId, stripe_setup_intent_id: setupIntent.id, stripe_payment_method_id: paymentMethodId },
    });
    return;
  }

  // A new card reads like the end of the errand; for a brand change it is not, and the fan is told.
  const reaffirmationStillRequired = Boolean(pledge.reaffirmation_required_at);
  await insertPledgeEvent(db, {
    pledgeId: pledge.id,
    eventType: "later_portion_activated",
    description: reaffirmationStillRequired
      ? "A new card was saved for this pledge. Its terms still need to be confirmed before it can be charged."
      : "A new card was saved for this pledge. Its terms are unchanged.",
    payload: {
      reason: "card_replacement",
      reaffirmation_still_required: reaffirmationStillRequired,
      reaffirmation_reason: pledge.reaffirmation_reason ?? null,
      stripe_event_id: stripeEventId,
      stripe_setup_intent_id: setupIntent.id,
      stripe_payment_method_id: paymentMethodId,
    },
  });
}

/**
 * `setup_intent.succeeded`: ARM THE DRAFT (pending, none) -> (confirmed, active), once. A settled
 * pledge is recorded as ignored (re-arming would revive it); an India-issued card is refused at
 * arming (the draft stays unarmed, so a different card can still arm it; the SetupIntent at Stripe
 * stays succeeded, so a saved payment method is never evidence of an armed pledge).
 */
export async function handleSetupIntentSucceeded(db: Db, { setupIntent, stripeEventId, stripe }: StripeEventContext & { setupIntent: Stripe.SetupIntent }): Promise<void> {
  const metadata = setupIntent.metadata || {};
  if (metadata.type !== "podcast_pledge") return;
  if (metadata.flow_phase === "card_replacement") {
    await cardReplacementSucceeded(db, setupIntent, stripeEventId);
    return;
  }
  const pledge = await getPledgeByMetadata(db, metadata.pledge_id, setupIntent.id);
  if (!pledge) return;

  if (!isUnarmedDraft(pledge)) {
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "later_portion_activated",
      description: `Ignored a Stripe setup_intent.succeeded event: this pledge is ${pledge.status ?? "unknown"} / ${pledge.conditional_status ?? "none"}, so arming it again would revive a pledge that has already settled.`,
      payload: {
        ignored: true,
        reason: "pledge_is_not_an_unarmed_draft",
        observed_status: pledge.status ?? null,
        observed_conditional_status: pledge.conditional_status ?? null,
        stripe_event_id: stripeEventId,
        stripe_setup_intent_id: setupIntent.id,
      },
    });
    return;
  }

  const cardCountry = await setupIntentCardCountry(stripe, setupIntent);
  if (cardCountry && UNSUPPORTED_CARD_COUNTRIES.includes(cardCountry)) {
    await recordPledgeArmingRefusal(db, pledge.id, CARD_COUNTRY_UNSUPPORTED_MESSAGE);
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "later_portion_activated",
      description: "Did not arm this pledge: the card was issued in a country where conditional pledges are not supported yet, so an off-session charge would be declined by rule.",
      payload: {
        ignored: true,
        reason: "card_country_unsupported",
        card_country: cardCountry,
        // Declared, so the row is listable by construction and self-heals when a different card arms it.
        observed_status: "pending",
        observed_conditional_status: "none",
        stripe_event_id: stripeEventId,
        stripe_setup_intent_id: setupIntent.id,
      },
    });
    return;
  }

  await finalizePledgeStatus(db, pledge.id, {
    status: "confirmed",
    conditionalStatus: "active",
    stripeSetupIntentId: setupIntent.id,
    stripePaymentMethodId: typeof setupIntent.payment_method === "string" ? setupIntent.payment_method : null,
    latestErrorMessage: null,
  });
  await insertPledgeEvent(db, {
    pledgeId: pledge.id,
    eventType: "later_portion_activated",
    description: laterActiveDescription(pledge as PledgeRowData),
    payload: { stripe_event_id: stripeEventId, stripe_setup_intent_id: setupIntent.id },
  });
}

/**
 * `setup_intent.setup_failed`: the card could not be saved. The reason is recorded WITHOUT moving
 * the lifecycle (the pledge stays an unarmed draft a different card can still arm).
 */
export async function handleSetupIntentFailed(db: Db, { setupIntent, stripeEventId }: StripeEventContext & { setupIntent: Stripe.SetupIntent }): Promise<void> {
  const metadata = setupIntent.metadata || {};
  if (metadata.type !== "podcast_pledge") return;
  const pledge = await getPledgeByMetadata(db, metadata.pledge_id, setupIntent.id);
  if (!pledge) return;
  const failureMessage = setupIntent.last_setup_error?.message ?? "That card could not be saved. Nothing was charged. You can try a different card.";
  await recordPledgeArmingRefusal(db, pledge.id, failureMessage);
  await insertPledgeEvent(db, {
    pledgeId: pledge.id,
    eventType: "later_portion_activated",
    description: "Did not arm this pledge: the card could not be saved.",
    payload: {
      ignored: true,
      reason: "setup_intent_failed",
      failure_code: setupIntent.last_setup_error?.code ?? null,
      failure_message: failureMessage,
      observed_status: "pending",
      observed_conditional_status: "none",
      stripe_event_id: stripeEventId,
      stripe_setup_intent_id: setupIntent.id,
    },
  });
}
