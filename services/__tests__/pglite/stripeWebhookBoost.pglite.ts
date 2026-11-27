// The Stripe webhook's boost handlers (`checkout.session.completed` / `.expired`, through
// `handleStripeEvent`) on real rows (PGlite): the `nomination_boosts` transition, the in-app row, and
// the `campaign.boosted` supporter event (its payload read off a fetch recorder; nothing reaches a
// network). The HTTP answer is the route's (`app/api/__tests__/contract/webhooks.test.ts`).
//
// Idempotency is a property of the TRANSITION, not of a check: the update matches only a still-pending
// row, so a Stripe retry matches nothing and answers no paid boost: no second notification or marketing
// sync. Both are the route's effects, off the response path, and never fail the webhook (a failure there
// would make Stripe retry a payment webhook over money that already moved); `deliver` runs them as it does.
import { after, afterEach, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { createPledgeTestDb, type PledgeTestDb } from "./_pledgeDb";
import { handleStripeEvent, sendBoostedSupporterEvent } from "@/services/pledges/webhook";
import { notifyBoostPaid } from "@/services/pledges/notifications";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
});

/** Every ops-runner submit, by path and body; answers like the worker so the client resolves. */
const posted: { url: string; body: Record<string, unknown> }[] = [];
const realFetch = globalThis.fetch;

beforeEach(() => {
  posted.length = 0;
  process.env.OPS_RUNNER_URL = "http://ops-runner.test";
  process.env.WORKER_API_KEY = "test";
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    posted.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
    return new Response(JSON.stringify({ success: true, error: null, data: { jobId: "j", deduped: false } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.OPS_RUNNER_URL;
  delete process.env.WORKER_API_KEY;
});

after(() => {
  globalThis.fetch = realFetch;
});

const stripe = {} as unknown as Stripe;

const checkoutEvent = (type: string, boostId: string, over: Record<string, unknown> = {}) =>
  ({
    id: `evt_${randomUUID()}`,
    type,
    data: { object: { metadata: { type: "nomination_boost", boost_id: boostId }, payment_status: "paid", payment_intent: "pi_abc", ...over } },
  }) as unknown as Stripe.Event;

/** One delivery as the route runs it: the handler, then (off the reply) a paid boost's two effects, each on its own. */
async function deliver(event: Stripe.Event) {
  const { paidBoost } = await handleStripeEvent(t.db, { event, stripe });
  if (paidBoost) {
    void notifyBoostPaid(t.db, paidBoost);
    sendBoostedSupporterEvent(t.db, paidBoost).catch(() => undefined);
  }
}

/** A show, a nominee, a signed-in booster (with an auth user to address), and their pending boost. */
async function seedBoost({ authUser = true }: { authUser?: boolean } = {}) {
  const tag = randomUUID().slice(0, 8);
  const podcastId = await t.insert("podcasts", { name: `Pod ${tag}`, slug: `pod-${tag}` });
  const nomineeId = await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `guest-${tag}`, first_name: "Guest", last_name: "A", profile_type: "reserved" });
  const userId = randomUUID();
  if (authUser) await t.pg.query("insert into auth.users (id) values ($1)", [userId]);
  const boosterId = await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `fan-${tag}`, first_name: "Fan", profile_type: "user", supabase_user_id: userId });
  const boostId = await t.insert("nomination_boosts", {
    podcast_id: podcastId,
    nominee_profile_id: nomineeId,
    profile_id: boosterId,
    email: `B.${tag}@X.com`,
    amount_cents: 1500,
    status: "pending",
  });
  return { boostId, podcastId, nomineeId, boosterId, userId, tag };
}

async function boostOf(boostId: string) {
  const [row] = await t.rows<Record<string, unknown>>("select status, stripe_payment_intent_id, paid_at from nomination_boosts where id = $1", [boostId]);
  return row;
}

const notificationsTo = (userId: string) =>
  t.rows<{ type: string; metadata: Record<string, unknown> }>("select type, metadata from notifications where \"to\" = $1", [userId]);

/** Waits for background work: until `done()` holds, or the deadline passes (a negative check waits it out). */
async function settle(done: () => Promise<boolean> | boolean = () => false, ms = 300) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await done()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe("checkout.session.completed for a boost", () => {
  test("marks the boost paid, writes the in-app row and fires campaign.boosted, on the first paid transition only", async () => {
    const s = await seedBoost();
    const event = checkoutEvent("checkout.session.completed", s.boostId);

    await deliver(event);
    await settle(async () => posted.length > 0 && (await notificationsTo(s.userId)).length > 0, 3000);

    const paid = await boostOf(s.boostId);
    assert.equal(paid.status, "paid");
    assert.equal(paid.stripe_payment_intent_id, "pi_abc");
    assert.ok(paid.paid_at);

    assert.equal(posted.length, 1);
    assert.equal(posted[0].url, "http://ops-runner.test/resend/supporter-event");
    const body = posted[0].body as { eventKey: string; sourceId: string; payload: { email: string; userId: string | null; guest: unknown; podcast: unknown } };
    assert.equal(body.eventKey, "campaign.boosted");
    assert.equal(body.sourceId, `boosted:${s.boostId}`);
    assert.equal(body.payload.email, `b.${s.tag}@x.com`);
    assert.equal(body.payload.userId, s.boosterId);
    assert.deepEqual(body.payload.guest, { slug: `guest-${s.tag}`, name: "Guest A" });
    assert.deepEqual(body.payload.podcast, { slug: `pod-${s.tag}`, name: `Pod ${s.tag}` });

    const rows = await notificationsTo(s.userId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].type, "BOOST_RECORDED");
    assert.equal(rows[0].metadata.boost_id, s.boostId);
    assert.equal(rows[0].metadata.podcast_id, s.podcastId);
    assert.equal(rows[0].metadata.nominee_profile_id, s.nomineeId);
    assert.equal(rows[0].metadata.total_amount_cents, 1500);

    // Stripe's retry: the row is no longer pending, so nothing matches and nothing is sent twice.
    await deliver(event);
    await settle();
    assert.deepEqual(await boostOf(s.boostId), paid);
    assert.equal(posted.length, 1);
    assert.equal((await notificationsTo(s.userId)).length, 1);
  });

  test("marks an unpaid session's boost failed, with no notification and no supporter event", async () => {
    const s = await seedBoost();

    await deliver(checkoutEvent("checkout.session.completed", s.boostId, { payment_status: "unpaid" }));
    await settle();

    const row = await boostOf(s.boostId);
    assert.equal(row.status, "failed");
    assert.equal(row.paid_at, null);
    assert.equal(posted.length, 0);
    assert.deepEqual(await notificationsTo(s.userId), []);
  });

  /**
   * THE LOAD-BEARING ONE. A failing in-app write must not reach the handler: a throw here tells
   * Stripe the event failed and it retries a payment webhook over money that already moved. The
   * booster's auth user is missing, so the notification insert violates its foreign key.
   */
  test("still resolves, and the boost is still paid, when the in-app row cannot be written", async () => {
    const s = await seedBoost({ authUser: false });
    const original = console.error;
    const logged: unknown[][] = [];
    console.error = (...args: unknown[]) => {
      logged.push(args);
    };
    try {
      await deliver(checkoutEvent("checkout.session.completed", s.boostId));
      await settle(() => posted.length > 0 && logged.some((args) => String(args[0]).includes("BOOST_RECORDED insert failed")), 3000);
    } finally {
      console.error = original;
    }

    assert.equal((await boostOf(s.boostId)).status, "paid");
    assert.deepEqual(await notificationsTo(s.userId), []);
    assert.ok(logged.some((args) => String(args[0]).includes("BOOST_RECORDED insert failed")));
    // The marketing sync does not depend on the in-app row.
    assert.equal(posted.length, 1);
  });
});

describe("checkout.session.expired for a boost", () => {
  test("expires a still-pending boost, and a redelivery changes nothing", async () => {
    const s = await seedBoost();
    const event = checkoutEvent("checkout.session.expired", s.boostId);

    await deliver(event);
    const expired = await boostOf(s.boostId);
    assert.equal(expired.status, "expired");
    await deliver(event);

    assert.deepEqual(await boostOf(s.boostId), expired);
  });

  test("leaves a paid boost alone", async () => {
    const s = await seedBoost();
    await deliver(checkoutEvent("checkout.session.completed", s.boostId));
    await settle(() => posted.length > 0, 3000);

    await deliver(checkoutEvent("checkout.session.expired", s.boostId));

    assert.equal((await boostOf(s.boostId)).status, "paid");
  });
});
