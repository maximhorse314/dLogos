// The Stripe webhook's pledge handlers (`services/pledges/webhook/*`, through `handleStripeEvent`) on
// real rows (PGlite): payment_intent.succeeded / payment_failed, refund.*, setup_intent.succeeded
// (arm-once and card country). Signature checks and the HTTP answer are the route's
// (`app/api/__tests__/contract/webhooks.test.ts`). Every handler is delivered twice somewhere below:
// Stripe redelivers, so the second delivery must change nothing and must not throw.
//
// The pledge pair (status, conditional_status) is CHECK-constrained to a closed set, so a transition
// is only legal from the states listed for it. Stripe retries and can deliver stray or out-of-order
// events; without a row-state guard the UPDATE raises 23514, Stripe reads that as a delivery failure
// and retries forever. These guards are row-state guards, not kill-switch gates: the webhook reports
// what already happened at Stripe, so it stays ungated.
import { before, describe, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { createPledgeTestDb, pledgeRow, type PledgeTestDb } from "./_pledgeDb";
import { CARD_COUNTRY_UNSUPPORTED_MESSAGE, handleStripeEvent } from "@/services/pledges/webhook";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
});

const id = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;

type Row = Record<string, unknown>;

/** A Stripe client with only the reads the handlers make; records every call and never reaches the network. */
function fakeStripe(retrievePaymentMethod: (pmId: string) => Promise<unknown> = async (pmId) => ({ id: pmId, card: { country: "US" } })) {
  const calls: string[] = [];
  const unexpected = (name: string) => async (objectId: string) => {
    calls.push(`${name}:${objectId}`);
    throw new Error(`${name} was not expected in this test`);
  };
  const stripe = {
    paymentMethods: {
      retrieve: async (pmId: string) => {
        calls.push(`paymentMethods.retrieve:${pmId}`);
        return retrievePaymentMethod(pmId);
      },
    },
    charges: { retrieve: unexpected("charges.retrieve") },
    paymentIntents: { retrieve: unexpected("paymentIntents.retrieve") },
  } as unknown as Stripe;
  return { stripe, calls };
}

const stripeEvent = (type: string, object: Row, eventId = id("evt")) => ({ id: eventId, type, data: { object } }) as unknown as Stripe.Event;

async function deliver(event: Stripe.Event, stripe: Stripe = fakeStripe().stripe) {
  return handleStripeEvent(t.db, { event, stripe });
}

/** The money columns of a pledge with `now` cents sent now and `later` cents conditional. */
function money(now: number, later: number): Row {
  const total = now + later;
  return {
    total_amount_cents: total,
    send_now_amount_cents: now,
    send_later_amount_cents: later,
    split_now_percent: Math.round((now / total) * 100),
    split_later_percent: 100 - Math.round((now / total) * 100),
    fee_cents: 0,
    earmark_cents: total,
  };
}

/** A show, a cause, and one pledge to it (confirmed, active, 0/10000 unless overridden). */
async function seedPledge(over: Row = {}) {
  const tag = randomUUID().slice(0, 8);
  const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: `show-${tag}` });
  const orgId = await t.insert("verified_organizations", {
    name: `Cause ${tag}`,
    website_url: "https://example.org",
    display_description: "d",
    ein: tag,
    is_501c3_verified: true,
  });
  const pledgeId = await t.insert("podcast_pledges", pledgeRow(podcastId, { recipient_organization_id: orgId, ...over }));
  return { pledgeId, orgId, podcastId };
}

async function seedTransaction(pledgeId: string, row: Row) {
  await t.insert("podcast_pledge_transactions", { pledge_id: pledgeId, ...row });
}

async function pledgeOf(pledgeId: string) {
  const [row] = await t.rows<Row>("select * from podcast_pledges where id = $1", [pledgeId]);
  return row;
}

async function ledger(pledgeId: string) {
  return t.rows<Row>(
    "select transaction_type, status, amount_cents, stripe_payment_intent_id, stripe_refund_id, failure_code, failure_message from podcast_pledge_transactions where pledge_id = $1 order by created_at, ctid",
    [pledgeId],
  );
}

async function events(pledgeId: string) {
  return t.rows<{ event_type: string; description: string | null; payload: Row }>(
    "select event_type, description, payload from podcast_pledge_events where pledge_id = $1 order by created_at, ctid",
    [pledgeId],
  );
}

/** Everything a delivery could move, minus the write timestamps a repeated write refreshes. */
async function snapshot(pledgeId: string) {
  const row = await pledgeOf(pledgeId);
  delete row.updated_at;
  delete row.refunded_at;
  return { pledge: row, ledger: await ledger(pledgeId), events: await events(pledgeId) };
}

/** Delivers the same event twice; the second delivery resolves and leaves every row as the first left it. */
async function deliverTwice(pledgeId: string, event: Stripe.Event, stripe?: Stripe) {
  await deliver(event, stripe);
  const first = await snapshot(pledgeId);
  await deliver(event, stripe);
  assert.deepEqual(await snapshot(pledgeId), first);
  return first;
}

const pair = (row: Row) => [row.status, row.conditional_status];

/**
 * R6: `charge.refunded` IS GONE. It fires only on a FULL refund, so every partial refund issued from
 * the Stripe dashboard was invisible, and it wrote ONE row carrying the cumulative amount keyed to
 * the charge's FIRST refund id. The `refund.*` events carry one refund each: one ledger row per
 * refund id, and a pledge transition only when the refunds for THAT charge cover it.
 */
describe("refunds, one ledger row per refund id", () => {
  /** A confirmed pledge whose later charge (2000) succeeded; 500 was sent now. */
  async function chargedPledge() {
    const piLater = id("pi_later");
    const { pledgeId } = await seedPledge({ ...money(500, 2000), conditional_status: "charged", conditional_payment_intent_id: piLater });
    await seedTransaction(pledgeId, { transaction_type: "send_later_charge", status: "succeeded", amount_cents: 2000, stripe_payment_intent_id: piLater });
    return { pledgeId, piLater };
  }

  const refundEvent = (piLater: string, refund: Row, type = "refund.created") =>
    stripeEvent(type, { payment_intent: piLater, metadata: { type: "podcast_pledge" }, ...refund });

  test("keeps the pledge confirmed when the later charge is fully refunded, once", async () => {
    const { pledgeId, piLater } = await chargedPledge();
    const reId = id("re");

    await deliverTwice(pledgeId, refundEvent(piLater, { id: reId, amount: 2000, status: "succeeded" }));

    const row = await pledgeOf(pledgeId);
    assert.deepEqual(pair(row), ["confirmed", "refunded"]);
    assert.ok(row.refunded_at);
    const refunds = (await ledger(pledgeId)).filter((r) => r.transaction_type === "refund");
    assert.deepEqual(
      refunds.map((r) => [r.stripe_refund_id, r.amount_cents, r.status]),
      [[reId, 2000, "succeeded"]],
    );
  });

  /** THE FIX ITSELF: a partial refund is recorded and visible, and the pledge is NOT called refunded. */
  test("records a partial refund with the intent it refunds, and leaves the pledge state alone", async () => {
    const { pledgeId, piLater } = await chargedPledge();
    const reId = id("re");

    await deliverTwice(pledgeId, refundEvent(piLater, { id: reId, amount: 500, status: "succeeded" }, "refund.updated"));

    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["confirmed", "charged"]);
    const refund = (await ledger(pledgeId)).find((r) => r.transaction_type === "refund");
    assert.equal(refund?.stripe_refund_id, reId);
    assert.equal(refund?.amount_cents, 500);
    assert.equal(refund?.stripe_payment_intent_id, piLater);
  });

  /** Each refund keys its OWN row, so two partials cannot overwrite one another. */
  test("keys each ledger row on the refund's own id, never the charge's first refund", async () => {
    const { pledgeId, piLater } = await chargedPledge();
    const first = id("re");
    const second = id("re");

    await deliver(refundEvent(piLater, { id: first, amount: 300, status: "succeeded" }));
    await deliver(refundEvent(piLater, { id: second, amount: 400, status: "succeeded" }));

    const refunds = (await ledger(pledgeId)).filter((r) => r.transaction_type === "refund");
    assert.deepEqual(
      refunds.map((r) => [r.stripe_refund_id, r.amount_cents]),
      [
        [first, 300],
        [second, 400],
      ],
    );
    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["confirmed", "charged"]);
  });

  test("counts partial refunds cumulatively: the one that completes the charge moves the pledge", async () => {
    const { pledgeId, piLater } = await chargedPledge();

    await deliver(refundEvent(piLater, { id: id("re"), amount: 1500, status: "succeeded" }));
    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["confirmed", "charged"]);
    await deliver(refundEvent(piLater, { id: id("re"), amount: 500, status: "succeeded" }));

    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["confirmed", "refunded"]);
  });

  /** A refund that has not succeeded moves no money and must not move the pledge. */
  test("records a failed refund without transitioning the pledge", async () => {
    const { pledgeId, piLater } = await chargedPledge();
    const reId = id("re");

    await deliverTwice(
      pledgeId,
      refundEvent(piLater, { id: reId, amount: 2000, status: "failed", failure_reason: "expired_or_canceled_card" }, "refund.failed"),
    );

    const refund = (await ledger(pledgeId)).find((r) => r.stripe_refund_id === reId);
    assert.equal(refund?.status, "failed");
    assert.equal(refund?.failure_code, "expired_or_canceled_card");
    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["confirmed", "charged"]);
  });

  /**
   * I3: THE CUMULATIVE COMPARISON IS SCOPED TO THE CHARGE BEING REFUNDED. Summing every succeeded
   * refund on the pledge would let a fully refunded SEND-NOW leg satisfy the send-later leg's total
   * and flip the pledge while its later charge is untouched.
   */
  test("does not let a refund of the other leg satisfy this charge's total", async () => {
    const { pledgeId, piLater } = await chargedPledge();
    const piNow = id("pi_now");
    await seedTransaction(pledgeId, { transaction_type: "send_now_charge", status: "succeeded", amount_cents: 500, stripe_payment_intent_id: piNow });
    // A big refund against the OTHER leg, already on the ledger.
    await seedTransaction(pledgeId, { transaction_type: "refund", status: "succeeded", amount_cents: 2000, stripe_refund_id: id("re"), stripe_payment_intent_id: piNow });

    await deliver(refundEvent(piLater, { id: id("re"), amount: 100, status: "succeeded" }));

    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["confirmed", "charged"]);
  });

  /**
   * I4: A SUCCEEDED REFUND IS NEVER DOWNGRADED. Stripe does not guarantee order, so a `pending`
   * `refund.created` can arrive after the `refund.updated` that settled it. It is recorded as a
   * `benign_duplicate`, NOT `ignored` (M13): `ignored` is a gate key for `pledge_unactioned_anomalies`,
   * and a settled refund staying settled is the guard working, not an operator task.
   */
  test("ignores an out-of-order event that would downgrade a succeeded refund", async () => {
    const { pledgeId, piLater } = await chargedPledge();
    const reId = id("re");
    await seedTransaction(pledgeId, { transaction_type: "refund", status: "succeeded", amount_cents: 2000, stripe_refund_id: reId, stripe_payment_intent_id: piLater });

    await deliverTwice(pledgeId, refundEvent(piLater, { id: reId, amount: 2000, status: "pending" }));

    assert.equal((await ledger(pledgeId)).find((r) => r.stripe_refund_id === reId)?.status, "succeeded");
    const timeline = await events(pledgeId);
    assert.equal(timeline.length, 1);
    assert.equal(timeline[0].payload.benign_duplicate, true);
    assert.equal(timeline[0].payload.reason, "refund_already_succeeded");
    assert.ok(timeline.every((e) => e.payload.ignored !== true));
  });

  /**
   * I8: `refund.failed` AFTER SETTLEMENT IS A BANK REJECTION, not an out-of-order event: the money
   * came back to us and the fan does not have it. The ledger stops claiming the money went back, and
   * the conflict is listable for a human; the pledge is NOT walked back (no admitted pair leaves
   * `refunded`).
   */
  test("does NOT swallow a refund.failed that reverses a settled refund, and records it", async () => {
    const piLater = id("pi_later");
    const { pledgeId } = await seedPledge({ ...money(500, 2000), conditional_status: "refunded", conditional_payment_intent_id: piLater });
    await seedTransaction(pledgeId, { transaction_type: "send_later_charge", status: "succeeded", amount_cents: 2000, stripe_payment_intent_id: piLater });
    const reId = id("re");
    await seedTransaction(pledgeId, { transaction_type: "refund", status: "succeeded", amount_cents: 2000, stripe_refund_id: reId, stripe_payment_intent_id: piLater });

    await deliverTwice(pledgeId, refundEvent(piLater, { id: reId, amount: 2000, status: "failed" }, "refund.failed"));

    assert.equal((await ledger(pledgeId)).find((r) => r.stripe_refund_id === reId)?.status, "failed");
    const reversal = (await events(pledgeId)).find((e) => e.payload.reason === "settled_refund_reversed");
    assert.ok(reversal);
    assert.equal(reversal.payload.pledge_state_write_skipped, true);
    assert.equal(reversal.payload.observed_status, "confirmed");
    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["confirmed", "refunded"]);
  });

  /** A LATER succeeded event for the same refund is still applied: monotonic, not immutable. */
  test("still applies a succeeded event for a refund already recorded as succeeded", async () => {
    const { pledgeId, piLater } = await chargedPledge();
    const reId = id("re");
    await seedTransaction(pledgeId, { transaction_type: "refund", status: "succeeded", amount_cents: 1500, stripe_refund_id: reId, stripe_payment_intent_id: piLater });

    await deliver(refundEvent(piLater, { id: reId, amount: 2000, status: "succeeded" }));

    assert.equal((await ledger(pledgeId)).find((r) => r.stripe_refund_id === reId)?.amount_cents, 2000);
    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["confirmed", "refunded"]);
  });

  /** A refund against an intent this pledge has no successful charge for is recorded, never dropped. */
  test("records an anomaly when no matching succeeded charge exists", async () => {
    const piOrphan = id("pi_orphan");
    const { pledgeId } = await seedPledge({ ...money(500, 2000), conditional_status: "charged", conditional_payment_intent_id: piOrphan });

    await deliverTwice(pledgeId, refundEvent(piOrphan, { id: id("re"), amount: 2000, status: "succeeded" }));

    assert.deepEqual(await ledger(pledgeId), []);
    const timeline = await events(pledgeId);
    assert.equal(timeline.length, 1);
    assert.equal(timeline[0].payload.ignored, true);
    assert.equal(timeline[0].payload.reason, "no_matching_succeeded_charge");
  });
});

describe("payment_intent.payment_failed row-state guards", () => {
  const failureEvent = (pledgeId: string, piId: string, flowPhase?: string) =>
    stripeEvent("payment_intent.payment_failed", {
      id: piId,
      amount: 2000,
      last_payment_error: { message: "Your card was declined", code: "card_declined" },
      metadata: { type: "podcast_pledge", pledge_id: pledgeId, ...(flowPhase ? { flow_phase: flowPhase } : {}) },
    });

  const later2000 = (status: string, conditional: string) => ({ ...money(0, 2000), status, conditional_status: conditional });

  // The conditional leg would write (X, 'failed'); only X = confirmed with a charge outstanding is admitted.
  for (const [status, conditional] of [
    ["pending", "none"],
    ["expired", "expired"],
    ["canceled", "canceled"],
    ["refunded", "refunded"],
    ["failed", "failed"],
    ["confirmed", "charged"],
    ["confirmed", "canceled"],
  ]) {
    test(`leaves a (${status}, ${conditional}) row untouched on a conditional failure, and records why once`, async () => {
      const { pledgeId } = await seedPledge(later2000(status, conditional));

      await deliverTwice(pledgeId, failureEvent(pledgeId, id("pi_fail"), "conditional_charge"));

      assert.deepEqual(pair(await pledgeOf(pledgeId)), [status, conditional]);
      assert.deepEqual(await ledger(pledgeId), []);
      const timeline = await events(pledgeId);
      assert.equal(timeline.length, 1);
      assert.equal(timeline[0].event_type, "later_charge_failed");
      assert.equal(timeline[0].payload.ignored, true);
      assert.equal(timeline[0].payload.leg, "conditional");
      assert.equal(timeline[0].payload.observed_status, status);
      assert.equal(timeline[0].payload.observed_conditional_status, conditional);
    });
  }

  for (const conditional of ["active", "scheduled_for_charge", "charging", "failed"]) {
    test(`applies the conditional failure from (confirmed, ${conditional}), landing on (confirmed, failed), once`, async () => {
      const { pledgeId } = await seedPledge(later2000("confirmed", conditional));
      const piId = id("pi_fail");

      await deliverTwice(pledgeId, failureEvent(pledgeId, piId, "conditional_charge"));

      const row = await pledgeOf(pledgeId);
      assert.deepEqual(pair(row), ["confirmed", "failed"]);
      assert.equal(row.conditional_payment_intent_id, piId);
      assert.equal(row.latest_error_message, "Your card was declined");
      assert.deepEqual(
        (await ledger(pledgeId)).map((r) => [r.transaction_type, r.status, r.stripe_payment_intent_id, r.failure_code]),
        [["send_later_charge", "failed", piId, "card_declined"]],
      );
      assert.deepEqual(
        (await events(pledgeId)).map((e) => e.event_type),
        ["later_charge_failed"],
      );
    });
  }

  // The initial leg's only legal failure target is (failed, failed): (failed, none) is not admitted,
  // so preserving the previous conditional_status was itself an illegal write.
  test("fails a (pending, none) draft to (failed, failed), not (failed, none)", async () => {
    const { pledgeId } = await seedPledge(later2000("pending", "none"));
    const event = failureEvent(pledgeId, id("pi_fail"));

    await deliver(event);
    const row = await pledgeOf(pledgeId);
    assert.deepEqual(pair(row), ["failed", "failed"]);
    assert.equal(row.latest_error_message, "Your card was declined");

    // A redelivery finds a failed row: it is left alone and recorded as an ignored initial-leg event,
    // and a third delivery collides on the event-id dedupe index.
    await deliver(event);
    const second = await snapshot(pledgeId);
    assert.deepEqual(pair(second.pledge), ["failed", "failed"]);
    assert.deepEqual(
      second.events.map((e) => [e.payload.ignored, e.payload.leg]),
      [[true, "initial"]],
    );
    await deliver(event);
    assert.deepEqual(await snapshot(pledgeId), second);
  });

  for (const [status, conditional] of [
    ["confirmed", "active"],
    ["confirmed", "charged"],
    ["refunded", "refunded"],
    ["canceled", "canceled"],
  ]) {
    test(`leaves a (${status}, ${conditional}) row untouched on an initial-leg failure`, async () => {
      const { pledgeId } = await seedPledge(later2000(status, conditional));

      await deliverTwice(pledgeId, failureEvent(pledgeId, id("pi_fail")));

      assert.deepEqual(pair(await pledgeOf(pledgeId)), [status, conditional]);
      const timeline = await events(pledgeId);
      assert.equal(timeline.length, 1);
      assert.equal(timeline[0].event_type, "later_charge_failed");
      assert.equal(timeline[0].payload.ignored, true);
      assert.equal(timeline[0].payload.leg, "initial");
    });
  }

  /**
   * The retry leg. A retry dispatches from exactly (confirmed, failed) and clears
   * latest_error_message as it does, so the webhook is the ONLY place a failing retry gets recorded:
   * a failed ledger row and the error message back on the row.
   */
  test("records a failed transaction and the error message when a retry declines", async () => {
    const { pledgeId } = await seedPledge({ ...later2000("confirmed", "failed"), latest_error_message: null });
    const piId = id("pi_retry_fail");

    await deliverTwice(pledgeId, failureEvent(pledgeId, piId, "conditional_charge_retry"));

    const row = await pledgeOf(pledgeId);
    assert.deepEqual(pair(row), ["confirmed", "failed"]);
    assert.equal(row.latest_error_message, "Your card was declined");
    assert.deepEqual(
      (await ledger(pledgeId)).map((r) => [r.transaction_type, r.status, r.stripe_payment_intent_id, r.amount_cents]),
      [["send_later_charge", "failed", piId, 2000]],
    );
  });

  // The widened failable set did not weaken the guard: a non-confirmed row is still refused.
  for (const [status, conditional] of [
    ["failed", "failed"],
    ["canceled", "canceled"],
    ["refunded", "refunded"],
    ["expired", "expired"],
    ["pending", "none"],
  ]) {
    test(`still refuses a retry decline against a (${status}, ${conditional}) row`, async () => {
      const { pledgeId } = await seedPledge(later2000(status, conditional));

      await deliverTwice(pledgeId, failureEvent(pledgeId, id("pi_retry_fail"), "conditional_charge_retry"));

      assert.deepEqual(pair(await pledgeOf(pledgeId)), [status, conditional]);
      assert.deepEqual(await ledger(pledgeId), []);
      const timeline = await events(pledgeId);
      assert.equal(timeline.length, 1);
      assert.equal(timeline[0].payload.ignored, true);
      assert.equal(timeline[0].payload.leg, "conditional");
    });
  }
});

/**
 * The mirror of the failure-path guard. D1 makes every new pledge 0-now/100-later, so a row with no
 * conditional portion is a pre-D1 send-now pledge, and confirming it writes (confirmed, 'none'), a
 * pair the CHECK does not admit. The money is still recorded; only the illegal transition is withheld.
 */
describe("payment_intent.succeeded, initial leg row-shape guard", () => {
  const successEvent = (pledgeId: string, piId: string, amount: number) =>
    stripeEvent("payment_intent.succeeded", { id: piId, amount, payment_method: "pm_1", metadata: { type: "podcast_pledge", pledge_id: pledgeId } });

  test("leaves a pure send-now row untouched, records the money, and does not throw", async () => {
    const { pledgeId } = await seedPledge({ ...money(500, 0), status: "pending", conditional_status: "none" });
    const piId = id("pi_now");

    await deliverTwice(pledgeId, successEvent(pledgeId, piId, 500));

    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["pending", "none"]);
    assert.deepEqual(
      (await ledger(pledgeId)).map((r) => [r.transaction_type, r.status, r.amount_cents, r.stripe_payment_intent_id]),
      [["send_now_charge", "succeeded", 500, piId]],
    );
    const timeline = await events(pledgeId);
    assert.equal(timeline.length, 1);
    assert.equal(timeline[0].event_type, "send_now_charge_succeeded");
    assert.equal(timeline[0].payload.pledge_state_write_skipped, true);
    assert.equal(timeline[0].payload.reason, "pure_send_now_shape_has_no_legal_confirmed_pair");
    assert.equal(timeline[0].payload.send_later_amount_cents, 0);
  });

  test("never writes (confirmed, none) for any pure send-now amount", async () => {
    for (const sendNow of [100, 5000, 100000]) {
      const { pledgeId } = await seedPledge({ ...money(sendNow, 0), status: "pending", conditional_status: "none" });

      await deliver(successEvent(pledgeId, id("pi_now"), sendNow));

      assert.deepEqual(pair(await pledgeOf(pledgeId)), ["pending", "none"]);
    }
  });

  test("still transitions a conditional row to (confirmed, active), once", async () => {
    const { pledgeId } = await seedPledge({ ...money(500, 2000), status: "pending", conditional_status: "none" });
    const piId = id("pi_now");

    await deliverTwice(pledgeId, successEvent(pledgeId, piId, 500));

    const row = await pledgeOf(pledgeId);
    assert.deepEqual(pair(row), ["confirmed", "active"]);
    assert.equal(row.immediate_payment_intent_id, piId);
    assert.equal(row.stripe_payment_method_id, "pm_1");
    assert.deepEqual(
      (await events(pledgeId)).map((e) => e.event_type),
      ["send_now_charge_succeeded", "later_portion_activated"],
    );
  });

  test("transitions a 0/100 pledge, the shape D1 guarantees", async () => {
    const { pledgeId } = await seedPledge({ ...money(0, 2500), status: "pending", conditional_status: "none" });

    await deliver(successEvent(pledgeId, id("pi_now"), 0));

    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["confirmed", "active"]);
  });
});

/**
 * The revival hazard. Arming writes (confirmed, active), which is legal from EVERY state, so the pair
 * CHECK is no backstop: a replayed or out-of-order setup_intent.succeeded would walk a settled pledge
 * back to active, re-arming it for a fresh off-session charge. The event-dedupe index cannot help
 * either (the row moves before the event insert), hence the state check: only (pending, none) arms.
 */
describe("setup_intent.succeeded arms once", () => {
  const setupEvent = (pledgeId: string, setiId: string, paymentMethod: unknown = "pm_1") =>
    stripeEvent("setup_intent.succeeded", { id: setiId, payment_method: paymentMethod, metadata: { type: "podcast_pledge", pledge_id: pledgeId } });

  // Every one of these is a LEGAL destination pair, which is why only a state check can stop it.
  // (confirmed, expired) is the shape staging actually holds.
  for (const [status, conditional] of [
    ["confirmed", "charged"],
    ["confirmed", "expired"],
    ["confirmed", "canceled"],
    ["confirmed", "failed"],
    ["confirmed", "active"],
    ["confirmed", "scheduled_for_charge"],
    ["refunded", "refunded"],
    ["canceled", "canceled"],
    ["expired", "expired"],
    ["failed", "failed"],
  ]) {
    test(`does not revive a (${status}, ${conditional}) pledge`, async () => {
      const { pledgeId } = await seedPledge({ ...money(0, 2500), status, conditional_status: conditional });
      const event = setupEvent(pledgeId, id("seti"));

      await deliverTwice(pledgeId, event);

      assert.deepEqual(pair(await pledgeOf(pledgeId)), [status, conditional]);
      const timeline = await events(pledgeId);
      assert.equal(timeline.length, 1);
      assert.equal(timeline[0].event_type, "later_portion_activated");
      assert.equal(timeline[0].payload.ignored, true);
      assert.equal(timeline[0].payload.reason, "pledge_is_not_an_unarmed_draft");
      assert.equal(timeline[0].payload.observed_status, status);
      assert.equal(timeline[0].payload.observed_conditional_status, conditional);
      // Present so the dedupe index collapses a duplicate delivery.
      assert.equal(timeline[0].payload.stripe_event_id, event.id);
    });
  }

  test("arms an unstarted (pending, none) draft, and a redelivery changes nothing", async () => {
    const { pledgeId } = await seedPledge({ ...money(0, 2500), status: "pending", conditional_status: "none" });
    const setiId = id("seti");

    await deliverTwice(pledgeId, setupEvent(pledgeId, setiId));

    const row = await pledgeOf(pledgeId);
    assert.deepEqual(pair(row), ["confirmed", "active"]);
    assert.equal(row.stripe_setup_intent_id, setiId);
    assert.equal(row.stripe_payment_method_id, "pm_1");
    assert.deepEqual(
      (await events(pledgeId)).map((e) => [e.event_type, e.payload.ignored ?? null]),
      [["later_portion_activated", null]],
    );
  });
});

/**
 * O2: an India-issued card must not arm a conditional pledge. A bare SetupIntent registers no
 * e-mandate, and without one an off-session charge on an India-issued card is declined BY RULE.
 * Arming anyway would promise the fan a working card for up to 90 days and fail at the one moment it
 * mattered, so the pledge stays an unarmed (pending, none) draft and says why.
 */
describe("setup_intent.succeeded, card country (O2)", () => {
  const unarmedDraft = () => seedPledge({ ...money(0, 2500), status: "pending", conditional_status: "none", latest_error_message: null });
  const setupEvent = (pledgeId: string, setiId: string, paymentMethod: unknown) =>
    stripeEvent("setup_intent.succeeded", { id: setiId, payment_method: paymentMethod, metadata: { type: "podcast_pledge", pledge_id: pledgeId } });
  const country = (code: string | undefined) => async (pmId: string) => ({ id: pmId, card: code ? { country: code } : {} });

  test("does NOT arm a pledge whose card was issued in India, records the reason, and stays refused on redelivery", async () => {
    const { pledgeId } = await unarmedDraft();
    const setiId = id("seti");

    await deliverTwice(pledgeId, setupEvent(pledgeId, setiId, "pm_1"), fakeStripe(country("IN")).stripe);

    // Only the message moves; the lifecycle does not, so a different card can still arm this pledge.
    const row = await pledgeOf(pledgeId);
    assert.deepEqual(pair(row), ["pending", "none"]);
    assert.equal(row.latest_error_message, CARD_COUNTRY_UNSUPPORTED_MESSAGE);
    const timeline = await events(pledgeId);
    assert.equal(timeline.length, 1);
    // The event_type union is CHECK-constrained with no country member: the payload says what happened.
    assert.equal(timeline[0].event_type, "later_portion_activated");
    assert.equal(timeline[0].payload.ignored, true);
    assert.equal(timeline[0].payload.reason, "card_country_unsupported");
    assert.equal(timeline[0].payload.card_country, "IN");
    assert.equal(timeline[0].payload.stripe_setup_intent_id, setiId);
  });

  test("arms normally for a US-issued card", async () => {
    const { pledgeId } = await unarmedDraft();

    await deliver(setupEvent(pledgeId, id("seti"), "pm_1"), fakeStripe(country("US")).stripe);

    const row = await pledgeOf(pledgeId);
    assert.deepEqual(pair(row), ["confirmed", "active"]);
    assert.equal(row.latest_error_message, null);
  });

  /** An unknown country is not evidence of an India-issued card: refusing on absence punishes a thin read. */
  test("arms normally when the country is missing", async () => {
    const { pledgeId } = await unarmedDraft();

    await deliver(setupEvent(pledgeId, id("seti"), "pm_1"), fakeStripe(country(undefined)).stripe);

    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["confirmed", "active"]);
  });

  test("arms normally when the payment method cannot be read at all, and logs it", async (ctx: TestContext) => {
    const errors = ctx.mock.method(console, "error", () => undefined);
    const { pledgeId } = await unarmedDraft();
    const unreachable = fakeStripe(async () => {
      throw new Error("Stripe is unreachable");
    });

    await deliver(setupEvent(pledgeId, id("seti"), "pm_1"), unreachable.stripe);

    assert.deepEqual(pair(await pledgeOf(pledgeId)), ["confirmed", "active"]);
    assert.ok(errors.mock.calls.some((call) => call.arguments[0] === "Could not read the card country for a pledge setup intent:"));
  });

  // An expanded payment method needs no second round-trip to Stripe.
  test("reads an already-expanded payment method without retrieving it", async () => {
    const { pledgeId } = await unarmedDraft();
    const fake = fakeStripe();

    await deliver(setupEvent(pledgeId, id("seti"), { id: "pm_1", card: { country: "IN" } }), fake.stripe);

    assert.deepEqual(fake.calls, []);
    const row = await pledgeOf(pledgeId);
    assert.deepEqual(pair(row), ["pending", "none"]);
    assert.equal(row.latest_error_message, CARD_COUNTRY_UNSUPPORTED_MESSAGE);
  });

  /** The country check is no way around the arm-once guard: a settled pledge is ignored before the card is read. */
  test("still refuses to re-arm a settled pledge before looking at the card", async () => {
    const { pledgeId } = await seedPledge({ ...money(0, 2500), status: "confirmed", conditional_status: "charged", latest_error_message: null });
    const fake = fakeStripe(country("US"));

    await deliver(setupEvent(pledgeId, id("seti"), "pm_1"), fake.stripe);

    assert.deepEqual(fake.calls, []);
    const row = await pledgeOf(pledgeId);
    assert.deepEqual(pair(row), ["confirmed", "charged"]);
    assert.equal(row.latest_error_message, null);
    assert.deepEqual(
      (await events(pledgeId)).map((e) => e.payload.reason),
      ["pledge_is_not_an_unarmed_draft"],
    );
  });
});
