import Stripe from "stripe";
import { after } from "next/server";
import { z } from "zod";
import { isAppError, logEvent } from "@/lib/errors";
import { guardRequest, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { getStripe } from "@/lib/pledging/stripe";
import { handleStripeEvent, sendBoostedSupporterEvent } from "@/services/pledges/webhook";
import { notifyBoostPaid } from "@/services/pledges/notifications";

/**
 * POST /api/v2/stripe/webhook: Stripe's deliveries. Kept HTTP by decision (Stripe calls it). The
 * route only lets the delivery in and answers: `guardRequest` (POST only, the old per-IP limit, no
 * origin or bot check: Stripe is neither a browser nor a user agent we know), the signature verified
 * over the RAW body, then `callService(handleStripeEvent)` (`services/pledges/webhook`, one handler
 * per event type; a boost it made paid gets its in-app row and marketing sync in `after()`) and the
 * same three replies Stripe always got: 200 received, 400 invalid signature (Stripe does not retry
 * it), 500 processing failed (Stripe retries; every handler is idempotent under redelivery).
 */

const CONFIG = { schema: z.unknown(), raw: null, methods: ["POST"], origin: false, bots: false, cors: false as const, limit: { key: "/api/v2/stripe/webhook", max: 100 } };

const RECEIVED = { success: true, error: null, data: { received: true } };
const INVALID_SIGNATURE = { success: false, error: "Invalid signature", data: null };
const PROCESSING_FAILED = { success: false, error: "Webhook processing failed", data: null };

export async function POST(request: Request) {
  let headers: Headers;
  try {
    ({ headers } = await guardRequest(request, CONFIG));
  } catch (error) {
    return toResponse(error);
  }

  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = Stripe.webhooks.constructEvent(body, request.headers.get("stripe-signature") ?? "", process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (error) {
    console.error("Webhook signature verification failed:", error);
    return toResponse(INVALID_SIGNATURE, { status: 400, headers });
  }

  try {
    await callService(handleStripeEvent, { event, stripe: getStripe() }, (r) => {
      // A boost this delivery made paid: its in-app row and its marketing sync, each on its own, after the reply.
      const boost = r.ok ? r.data.paidBoost : undefined;
      if (boost) {
        after(() => callService(notifyBoostPaid, boost).catch(() => undefined));
        after(() => callService(sendBoostedSupporterEvent, boost).catch(() => undefined));
      }
      return {};
    });
    return toResponse(RECEIVED, { headers });
  } catch (error) {
    // callService reported the failure; this ties it to the delivery Stripe will retry.
    logEvent("error", "stripe webhook processing failed", { eventId: event.id, eventType: event.type, code: isAppError(error) ? error.code : "internal" });
    return toResponse(PROCESSING_FAILED, { status: 500, headers });
  }
}
