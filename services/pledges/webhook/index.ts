import type Stripe from "stripe";
import type { Db } from "@/db/client";
import { handleBoostCheckoutCompleted, handleBoostCheckoutExpired, type PaidBoost } from "./boostCheckout";
import { handlePaymentIntentFailed } from "./paymentIntentFailed";
import { handlePaymentIntentSucceeded } from "./paymentIntentSucceeded";
import { handlePaymentMethodUpdated } from "./paymentMethodUpdated";
import { handleRefundEvent } from "./refund";
import { handleSetupIntentFailed, handleSetupIntentSucceeded } from "./setupIntent";

/**
 * THE STRIPE WEBHOOK'S BODY (`app/api/v2/stripe/webhook/route.ts` verifies the signature and calls
 * this): one handler per event type. Every handler is idempotent under Stripe's redelivery (the
 * event-id dedupe index on pledge events, the first-transition guards on boosts, the ledger keyed
 * by refund and intent id) and records an anomaly rather than throwing once its operative write is
 * done, because a throw makes Stripe redeliver a fact already recorded. An event type not listed
 * here is acknowledged and ignored. `charge.refunded` is gone on purpose (R6): it fires only on a
 * FULL refund; the `refund.*` events carry one refund each. `paidBoost` is a boost this delivery
 * made paid, for the route's effects (its in-app row and marketing sync, after the response).
 */
export async function handleStripeEvent(db: Db, { event, stripe }: { event: Stripe.Event; stripe: Stripe }): Promise<{ handled: boolean; paidBoost?: PaidBoost }> {
  const context = { stripe, stripeEventId: event.id };
  switch (event.type) {
    case "payment_intent.succeeded":
      await handlePaymentIntentSucceeded(db, { ...context, paymentIntent: event.data.object as Stripe.PaymentIntent });
      return { handled: true };
    case "payment_intent.payment_failed":
      await handlePaymentIntentFailed(db, { ...context, paymentIntent: event.data.object as Stripe.PaymentIntent });
      return { handled: true };
    case "setup_intent.succeeded":
      await handleSetupIntentSucceeded(db, { ...context, setupIntent: event.data.object as Stripe.SetupIntent });
      return { handled: true };
    case "setup_intent.setup_failed":
      await handleSetupIntentFailed(db, { ...context, setupIntent: event.data.object as Stripe.SetupIntent });
      return { handled: true };
    case "refund.created":
    case "refund.updated":
    case "refund.failed":
      await handleRefundEvent(db, { ...context, refund: event.data.object as Stripe.Refund });
      return { handled: true };
    case "payment_method.automatically_updated":
      // THE WHOLE EVENT: the brand change is only in `event.data.previous_attributes` (R3).
      await handlePaymentMethodUpdated(db, { ...context, event });
      return { handled: true };
    case "checkout.session.completed": {
      const paidBoost = await handleBoostCheckoutCompleted(db, { session: event.data.object as Stripe.Checkout.Session });
      return paidBoost ? { handled: true, paidBoost } : { handled: true };
    }
    case "checkout.session.expired":
      await handleBoostCheckoutExpired(db, { session: event.data.object as Stripe.Checkout.Session });
      return { handled: true };
    default:
      return { handled: false };
  }
}

export { CARD_COUNTRY_UNSUPPORTED_MESSAGE } from "./setupIntent";
export { sendBoostedSupporterEvent, type PaidBoost } from "./boostCheckout";
export {
  handleBoostCheckoutCompleted,
  handleBoostCheckoutExpired,
  handlePaymentIntentFailed,
  handlePaymentIntentSucceeded,
  handlePaymentMethodUpdated,
  handleRefundEvent,
  handleSetupIntentFailed,
  handleSetupIntentSucceeded,
};
