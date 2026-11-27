/** @jest-environment node */
import Stripe from "stripe";
import { callRoute, type RouteModule } from "@/__tests__/helpers/apiRoute";
import { contractEnvironment } from "./battery";

// Postgres (PGlite in demo mode) cannot load under jest. The admin gate reads the caller's email
// through Drizzle (`services/admin/actor`): both sides of a contract get the same empty answer (no
// profile email). With `mockDbDown` set, every query throws instead (the webhook's failure path).
let mockDbDown = false;
jest.mock("@/db/client", () => ({
  getDb: async () => (mockDbDown ? {} : { select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }) }),
}));

const stripeEvent = (type: string) => JSON.stringify({ id: "evt_contract", object: "event", type, data: { object: { id: "obj_contract", object: "customer" } } });
const signed = (payload: string, secret = "whsec_contract") =>
  new Stripe("sk_test_contract").webhooks.generateTestHeaderString({ payload, secret });

// No route here has a Pages twin left to compare against, so the battery has no cases:
// - the Stripe webhook is native (guardRequest -> handleStripeEvent in services/pledges/webhook): its replies
//   to Stripe are pinned below, and each event handler runs on rows in services/__tests__/pglite/stripeWebhook*.pglite.ts;
// - /api/v2/mux/webhook is native (guardRequest + services/media applyMuxEvent): its HTTP cases are in
//   __tests__/app/api/v2/mux/webhook.test.ts and the event on PGlite (media.pglite.ts);
// - /api/v2/n8n/webhook retired to legacy/app-router (P8);
// - /api/v2/external/upload-votes was rewritten natively (guardRequest + services/votes importVotes): its import is
//   pinned on PGlite (votes.pglite.ts) and its HTTP cases in __tests__/app/api/v2/external/upload-votes/route.test.ts;
// - the product reads (nominations/[slug]/[handle], …/seeding-status, seeding/overview) moved onto guardRequest:
//   their HTTP cases are __tests__/app/api/v2/product/product.test.ts, their reads productApi.pglite.ts.
contractEnvironment();

describe("the Stripe webhook verifies Stripe's signature over the exact request bytes", () => {
  const post = (body: string, signature?: string) =>
     
    callRoute(require("@/app/api/v2/stripe/webhook/route") as RouteModule, {
      method: "POST",
      path: "/api/v2/stripe/webhook",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.30.0.1", ...(signature && { "stripe-signature": signature }) },
      body,
    });

  it("accepts a correctly signed event with 200", async () => {
    const payload = stripeEvent("customer.created");
    const res = await post(payload, signed(payload));
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ success: true, error: null, data: { received: true } });
  });

  it("rejects a wrong secret, a tampered body and a missing signature with 400", async () => {
    const payload = stripeEvent("customer.created");
    for (const res of [await post(payload, signed(payload, "whsec_wrong")), await post(payload + " ", signed(payload)), await post(payload)]) {
      expect(res.status).toBe(400);
      expect(JSON.parse(res.body)).toEqual({ success: false, error: "Invalid signature", data: null });
    }
  });

  it("answers 500 when a signed event fails to process, so Stripe redelivers it", async () => {
    // The database handle throws on every query, so the pledge lookup fails.
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockDbDown = true;
    const payload = JSON.stringify({
      id: "evt_contract_fail",
      object: "event",
      type: "payment_intent.succeeded",
      data: { object: { id: "pi_contract", object: "payment_intent", metadata: { type: "podcast_pledge", pledge_id: "10000000-0000-4000-8000-000000000001" } } },
    });
    const res = await post(payload, signed(payload)).finally(() => (mockDbDown = false));
    expect(res.status).toBe(500);
    expect(JSON.parse(res.body)).toEqual({ success: false, error: "Webhook processing failed", data: null });
  });

  it("acknowledges an event type it does not handle with 200", async () => {
    const payload = stripeEvent("customer.deleted");
    const res = await post(payload, signed(payload));
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ success: true, error: null, data: { received: true } });
  });
});
