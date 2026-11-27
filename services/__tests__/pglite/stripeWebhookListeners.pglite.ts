// The Stripe webhook's P4 listeners (`services/pledges/webhook/*`) against real rows (PGlite): the
// brand-change listener, the failed setup, the card replacement, refund metadata resolution, and the
// branch that decides what happens when a fan revokes while their card is being charged. Each case
// calls the handler directly with a hand-written Stripe fake (no network) and asserts what it leaves
// behind: the pledge pair, its timeline events (anomalies by their `observed_status` /
// `observed_conditional_status` keys, which is what `pledge_unactioned_anomalies` lists by), the
// ledger, the communications outbox and the in-app notifications. Every handler must be idempotent
// under Stripe's redelivery. `npm run test:pglite`.
import { before, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { NotificationType } from "@/interfaces/notification";
import {
  handlePaymentIntentFailed,
  handlePaymentIntentSucceeded,
  handlePaymentMethodUpdated,
  handleRefundEvent,
  handleSetupIntentFailed,
  handleSetupIntentSucceeded,
} from "@/services/pledges/webhook";
import { createPledgeTestDb, daysFromNow, pledgeRow, type PledgeTestDb } from "./_pledgeDb";
import { notificationsTo, seedProfile } from "./_notifications";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
  // The outbox writes nothing while its switch is off; every receipt asserted below needs it on.
  await t.pg.query("insert into app_configs (key, value) values ('pledge_communications_enabled', 'true')");
});

type Row = Record<string, unknown>;
interface EventRow {
  event_type: string;
  description: string;
  payload: Row;
}

/** A show, its nominee, a cause, a backer (linked to an auth user unless told otherwise) and their pledge. */
async function backing(over: Row = {}, { backer = true, linked = true }: { backer?: boolean; linked?: boolean } = {}) {
  const tag = randomUUID().slice(0, 8);
  const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: `show-${tag}` });
  const nomineeId = await t.insert("profiles", { slug: `guest-${tag}`, first_name: "Ada", last_name: "Lovelace", profile_type: "reserved" });
  const fan = backer ? await seedProfile(t, {}, linked) : null;
  const orgId = await t.insert("verified_organizations", { name: `Cause ${tag}`, website_url: "https://example.org", display_description: "d", ein: tag, is_501c3_verified: true });
  const paymentMethodId = `pm_${tag}`;
  const pledgeId = await t.insert(
    "podcast_pledges",
    pledgeRow(podcastId, {
      nominee_profile_id: nomineeId,
      backer_id: fan?.profileId ?? null,
      recipient_organization_id: orgId,
      recipient_organization_name_snapshot: `Cause ${tag}`,
      podcast_name_snapshot: `Show ${tag}`,
      podcast_slug_snapshot: `show-${tag}`,
      guest_name_snapshot: "Ada Lovelace",
      stripe_customer_id: "cus_test",
      stripe_payment_method_id: paymentMethodId,
      ...over,
    }),
  );
  return { tag, podcastId, nomineeId, orgId, pledgeId, paymentMethodId, authId: fan?.authId ?? null, intentId: `pi_${tag}` };
}

const pledge = async (id: string) => (await t.rows<Row>("select * from podcast_pledges where id = $1", [id]))[0];
const events = (id: string) => t.rows<EventRow>("select event_type, description, payload from podcast_pledge_events where pledge_id = $1 order by created_at, ctid", [id]);
const transactions = (id: string) =>
  t.rows<Row>("select transaction_type, status, amount_cents, stripe_payment_intent_id, stripe_refund_id from podcast_pledge_transactions where pledge_id = $1 order by created_at, ctid", [id]);
const communications = (id: string) => t.rows<{ kind: string; status: string; render_snapshot: Row }>("select kind, status, render_snapshot from podcast_pledge_communications where pledge_id = $1 order by created_at, ctid", [id]);
const byReason = (rows: EventRow[], reason: string) => rows.filter((e) => e.payload.reason === reason);

/** A Stripe client with only the reads the webhook makes; a read with no answer throws, and every call is recorded. */
function fakeStripe(answers: { charge?: Row | Error; intent?: Row | Error } = {}) {
  const calls: string[] = [];
  const answer = async (kind: string, id: string, value: Row | Error | undefined) => {
    calls.push(`${kind}:${id}`);
    if (value instanceof Error) throw value;
    if (!value) throw new Error(`the fake has no ${kind} ${id}`);
    return value;
  };
  const stripe = {
    charges: { retrieve: (id: string) => answer("charges", id, answers.charge) },
    paymentIntents: { retrieve: (id: string) => answer("paymentIntents", id, answers.intent) },
    paymentMethods: { retrieve: (id: string) => answer("paymentMethods", id, undefined) },
  } as unknown as Stripe;
  return { stripe, calls };
}

/**
 * R3. A card brand change voids the cardholder agreement for merchant-initiated transactions, so an
 * off-session pledge charge cannot proceed until the fan re-affirms.
 */
describe("payment_method.automatically_updated", () => {
  function brandChange(paymentMethodId: string, previousBrand: string | null, currentBrand: string | null, id = `evt_${randomUUID()}`) {
    return {
      id,
      type: "payment_method.automatically_updated",
      data: {
        object: { id: paymentMethodId, card: currentBrand ? { brand: currentBrand } : {} },
        previous_attributes: previousBrand ? { card: { brand: previousBrand } } : {},
      },
    } as unknown as Stripe.Event;
  }

  test("flags every chargeable pledge on the card for re-affirmation, records why, and leaves a settled one alone", async () => {
    const n = await backing({ status: "confirmed", conditional_status: "active" });
    const settledId = await t.insert("podcast_pledges", pledgeRow(n.podcastId, { conditional_status: "charged", stripe_payment_method_id: n.paymentMethodId }));
    const event = brandChange(n.paymentMethodId, "visa", "mastercard");

    await handlePaymentMethodUpdated(t.db, { stripeEventId: event.id, event });

    const row = await pledge(n.pledgeId);
    assert.equal(row.reaffirmation_reason, "card_brand_changed");
    assert.ok(row.reaffirmation_required_at);
    assert.equal(row.status, "confirmed");
    assert.equal(row.conditional_status, "active");
    const [flagged] = await events(n.pledgeId);
    assert.equal(flagged.event_type, "reaffirmation_required");
    assert.equal(flagged.payload.previous_brand, "visa");
    assert.equal(flagged.payload.current_brand, "mastercard");
    assert.equal(flagged.payload.stripe_event_id, event.id);

    assert.equal((await pledge(settledId)).reaffirmation_required_at, null);
    assert.equal((await events(settledId)).length, 0);
  });

  /**
   * THE COPY RULE, the substantive half of R3: no pre-flight check exists (the per-currency minimum
   * rules out a probe charge, and a SetupIntent exposes no `off_session`), so any claim that the
   * card stopped working would be unfounded.
   */
  test("never states that the card failed", async () => {
    const n = await backing();
    const event = brandChange(n.paymentMethodId, "visa", "amex");
    await handlePaymentMethodUpdated(t.db, { stripeEventId: event.id, event });

    const [{ description }] = await events(n.pledgeId);
    assert.doesNotMatch(description, /declin|fail|expire|invalid|stopped working/i);
    assert.match(description, /confirm it again/i);
  });

  // An expiry-date or last4 update is exactly what the card updater is FOR; treating it as a
  // re-authorization would ask every backer to re-affirm each time their bank reissued a card.
  test("ignores an update that is not a brand change", async () => {
    const n = await backing();
    const event = {
      id: `evt_${randomUUID()}`,
      type: "payment_method.automatically_updated",
      data: { object: { id: n.paymentMethodId, card: { brand: "visa", exp_year: 2031 } }, previous_attributes: { card: { exp_year: 2028 } } },
    } as unknown as Stripe.Event;

    await handlePaymentMethodUpdated(t.db, { stripeEventId: event.id, event });

    assert.equal((await pledge(n.pledgeId)).reaffirmation_required_at, null);
    assert.equal((await events(n.pledgeId)).length, 0);
  });

  test("does not re-flag a pledge that is already waiting for re-affirmation", async () => {
    const flaggedAt = "2026-08-01T00:00:00.000Z";
    const n = await backing({ reaffirmation_required_at: flaggedAt, reaffirmation_reason: "card_brand_changed" });
    const event = brandChange(n.paymentMethodId, "visa", "mastercard");

    await handlePaymentMethodUpdated(t.db, { stripeEventId: event.id, event });

    assert.equal(new Date((await pledge(n.pledgeId)).reaffirmation_required_at as string).toISOString(), flaggedAt);
    assert.equal((await events(n.pledgeId)).length, 0);
    assert.equal((await notificationsTo(t, n.authId!)).length, 0);
  });

  test("a redelivered event flags, records and notifies once", async () => {
    const n = await backing();
    const event = brandChange(n.paymentMethodId, "visa", "mastercard");

    await handlePaymentMethodUpdated(t.db, { stripeEventId: event.id, event });
    await handlePaymentMethodUpdated(t.db, { stripeEventId: event.id, event });

    assert.equal((await events(n.pledgeId)).length, 1);
    assert.equal((await notificationsTo(t, n.authId!)).length, 1);
  });
});

/**
 * Imp-4: THE RE-AFFIRMATION REQUEST REACHES THE BACKER. Setting the flag makes the pledge
 * UNCHARGEABLE (the claim refuses `reaffirmation_required`), so without the notification the pledge
 * silently stops working.
 */
describe("the brand change notifies the backer", () => {
  const brandChange = (paymentMethodId: string) =>
    ({
      id: `evt_${randomUUID()}`,
      type: "payment_method.automatically_updated",
      data: { object: { id: paymentMethodId, card: { brand: "mastercard" } }, previous_attributes: { card: { brand: "visa" } } },
    }) as unknown as Stripe.Event;

  test("notifies each affected backer with the pledge's facts", async () => {
    const n = await backing({ total_amount_cents: 2500 });
    const event = brandChange(n.paymentMethodId);

    await handlePaymentMethodUpdated(t.db, { stripeEventId: event.id, event });

    const [row] = await notificationsTo(t, n.authId!);
    assert.equal(row.type, NotificationType.PLEDGE_REAFFIRMATION_REQUIRED);
    assert.equal(row.from, null);
    assert.deepEqual(row.metadata, {
      pledge_id: n.pledgeId,
      podcast_id: n.podcastId,
      podcast_slug: `show-${n.tag}`,
      podcast_name: `Show ${n.tag}`,
      nominee_name: "Ada Lovelace",
      total_amount_cents: 2500,
    });
  });

  // THE FLAG IS ALREADY SET: one backer's notification failure cannot cost the others, or fail the event.
  test("still resolves, and still flags, when the notification cannot be written", async () => {
    const errors = mock.method(console, "error", () => {});
    try {
      const n = await backing();
      // An auth id with no `auth.users` row: the notification insert fails on its foreign key.
      await t.pg.query("update profiles set supabase_user_id = $1 where id = (select backer_id from podcast_pledges where id = $2)", [randomUUID(), n.pledgeId]);
      const event = brandChange(n.paymentMethodId);

      await assert.doesNotReject(handlePaymentMethodUpdated(t.db, { stripeEventId: event.id, event }));

      assert.equal((await pledge(n.pledgeId)).reaffirmation_reason, "card_brand_changed");
      assert.equal((await events(n.pledgeId)).length, 1);
      assert.ok(errors.mock.callCount() > 0);
    } finally {
      errors.mock.restore();
    }
  });

  // An unnotifiable backer is not a reason to leave a pledge chargeable under an agreement that no longer covers it.
  test("flags a pledge with no backer without notifying anyone", async () => {
    const n = await backing({}, { backer: false });
    const event = brandChange(n.paymentMethodId);

    await handlePaymentMethodUpdated(t.db, { stripeEventId: event.id, event });

    assert.equal((await pledge(n.pledgeId)).reaffirmation_reason, "card_brand_changed");
    const [{ count }] = await t.rows<{ count: number }>("select count(*)::int as count from notifications where metadata->>'pledge_id' = $1", [n.pledgeId]);
    assert.equal(count, 0);
  });
});

/**
 * A setup that FAILED. Only `setup_intent.succeeded` used to be handled, so a fan whose card was
 * refused at arming time had a pledge that stayed a silent `pending` draft with no reason recorded.
 */
describe("setup_intent.setup_failed", () => {
  test("records the reason WITHOUT moving the lifecycle, so another card can still arm it, once under redelivery", async () => {
    const n = await backing({ status: "pending", conditional_status: "none" });
    const stripeEventId = `evt_${randomUUID()}`;
    const setupIntent = {
      id: `seti_${n.tag}`,
      metadata: { type: "podcast_pledge", pledge_id: n.pledgeId },
      last_setup_error: { code: "card_declined", message: "Your card was declined." },
    } as unknown as Stripe.SetupIntent;
    const { stripe } = fakeStripe();

    await handleSetupIntentFailed(t.db, { stripe, stripeEventId, setupIntent });
    await handleSetupIntentFailed(t.db, { stripe, stripeEventId, setupIntent });

    const row = await pledge(n.pledgeId);
    // Marking this `failed` would strand a draft the fan can still fix with a different card.
    assert.equal(row.status, "pending");
    assert.equal(row.conditional_status, "none");
    assert.equal(row.latest_error_message, "Your card was declined.");
    const rows = await events(n.pledgeId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].payload.ignored, true);
    assert.equal(rows[0].payload.reason, "setup_intent_failed");
    assert.equal(rows[0].payload.failure_code, "card_declined");
    assert.equal(rows[0].payload.observed_status, "pending");
    assert.equal(rows[0].payload.observed_conditional_status, "none");
  });
});

/**
 * REVOCATION DURING `charging`. `revoke_pledge` refuses the terminal transition while a charge is in
 * flight and records the request instead, because money may already be moving. These are the
 * resolution of that window in both directions.
 */
describe("a revocation requested while the charge was in flight", () => {
  const inFlight = { status: "confirmed", conditional_status: "charging", revocation_requested_at: "2026-08-12T10:00:00.000Z", expires_at: daysFromNow(60) };

  const declined = (n: Awaited<ReturnType<typeof backing>>) =>
    ({
      id: n.intentId,
      amount: 10_000,
      metadata: { type: "podcast_pledge", pledge_id: n.pledgeId, flow_phase: "conditional_charge", attempt_key: `attempt_${n.tag}` },
      last_payment_error: { code: "card_declined", message: "Your card was declined." },
    }) as unknown as Stripe.PaymentIntent;

  const succeeded = (n: Awaited<ReturnType<typeof backing>>) =>
    ({
      id: n.intentId,
      amount: 10_000,
      payment_method: n.paymentMethodId,
      metadata: { type: "podcast_pledge", pledge_id: n.pledgeId, flow_phase: "conditional_charge", attempt_key: `attempt_${n.tag}` },
    }) as unknown as Stripe.PaymentIntent;

  async function closeNomination(n: Awaited<ReturnType<typeof backing>>) {
    await t.insert("nomination_pledge_closures", { podcast_id: n.podcastId, nominee_profile_id: n.nomineeId, reason: "The show ended." });
  }

  // NOT (confirmed, failed): that would leave a revoked pledge in the retry and grace surfaces,
  // telling a fan who already revoked that their card needs fixing.
  test("applies the revocation when the charge DECLINES, because nothing moved, and sends the revocation receipt", async () => {
    const n = await backing(inFlight);
    const stripeEventId = `evt_${randomUUID()}`;
    const { stripe } = fakeStripe();

    await handlePaymentIntentFailed(t.db, { stripe, stripeEventId, paymentIntent: declined(n) });

    const row = await pledge(n.pledgeId);
    assert.equal(row.status, "canceled");
    assert.equal(row.conditional_status, "canceled");
    assert.ok(row.cancelled_at);
    const [txn] = await transactions(n.pledgeId);
    assert.equal(txn.transaction_type, "send_later_charge");
    assert.equal(txn.status, "failed");
    const applied = byReason(await events(n.pledgeId), "revocation_applied_after_decline");
    assert.equal(applied.length, 1);
    assert.equal(applied[0].event_type, "later_charge_canceled");
    assert.equal(applied[0].payload.stripe_event_id, stripeEventId);
    const kinds = (await communications(n.pledgeId)).map((c) => c.kind);
    assert.ok(kinds.includes("pledge_revoked"));
    assert.ok(!kinds.includes("pledge_pledging_closed"));
    // A fan who revoked is not told their card failed.
    assert.ok(!kinds.includes("pledge_charge_failed"));

    // Redelivery: the revocation, the ledger and the receipt stay single.
    await handlePaymentIntentFailed(t.db, { stripe, stripeEventId, paymentIntent: declined(n) });
    assert.equal((await pledge(n.pledgeId)).conditional_status, "canceled");
    assert.equal((await transactions(n.pledgeId)).length, 1);
    assert.equal(byReason(await events(n.pledgeId), "revocation_applied_after_decline").length, 1);
    assert.equal((await communications(n.pledgeId)).length, 1);
  });

  /**
   * I3: D9's MANDATORY CLOSURE NOTICE. The close route suppresses its own email for a pledge whose
   * charge is in flight and leaves the charge-outcome handler to send the right document. On a decline
   * the closure notice REPLACES the revocation receipt, so ONE document says both things, carrying
   * the reason the admin gave.
   */
  test("sends the CLOSURE notice instead of the revocation receipt when the charge declines on a closed nomination", async () => {
    const n = await backing(inFlight);
    await closeNomination(n);

    await handlePaymentIntentFailed(t.db, { stripe: fakeStripe().stripe, stripeEventId: `evt_${randomUUID()}`, paymentIntent: declined(n) });

    const sent = await communications(n.pledgeId);
    assert.deepEqual(
      sent.map((c) => c.kind),
      ["pledge_pledging_closed"],
    );
    assert.equal((sent[0].render_snapshot.context as Row).closureReason, "The show ended.");
  });

  /**
   * The charge WON. The row stays `charged` because it was, and the CONFLICT is recorded so a human
   * resolves it; no refund is invented here (P7's). THE KEYS ARE THE POINT: `pledge_unactioned_anomalies`
   * gates on `pledge_state_write_skipped` / `ignored` and checks the pledge is STILL in the observed
   * pair. `pledge_state_write_skipped` is true OF THE REVOCATION: (canceled, canceled) never landed.
   * The anomaly carries `conflict_stripe_event_id`, never `stripe_event_id`, or the dedupe index
   * would swallow it against the charge's own event (C3).
   */
  test("records a listable anomaly when the charge SUCCEEDS, keeps it charged, and sends the charge receipt", async () => {
    const n = await backing(inFlight);
    const stripeEventId = `evt_${randomUUID()}`;
    const { stripe } = fakeStripe();

    await handlePaymentIntentSucceeded(t.db, { stripe, stripeEventId, paymentIntent: succeeded(n) });

    const row = await pledge(n.pledgeId);
    assert.equal(row.status, "confirmed");
    assert.equal(row.conditional_status, "charged");
    assert.equal(row.cancelled_at, null);
    const [txn] = await transactions(n.pledgeId);
    assert.equal(txn.status, "succeeded");
    assert.equal(txn.transaction_type, "send_later_charge");
    const rows = await events(n.pledgeId);
    const charge = rows.filter((e) => e.event_type === "later_charge_succeeded" && e.payload.stripe_event_id === stripeEventId);
    assert.equal(charge.length, 1);
    const [anomaly] = byReason(rows, "revocation_not_applied_charge_succeeded");
    assert.equal(anomaly.payload.pledge_state_write_skipped, true);
    assert.equal(anomaly.payload.observed_status, "confirmed");
    assert.equal(anomaly.payload.observed_conditional_status, "charged");
    assert.equal(anomaly.payload.conflict_stripe_event_id, stripeEventId);
    assert.equal(anomaly.payload.stripe_event_id, undefined);
    assert.equal(anomaly.payload.pledging_closed, false);
    assert.deepEqual(
      (await communications(n.pledgeId)).map((c) => c.kind),
      ["pledge_charge_succeeded"],
    );
    assert.equal((await notificationsTo(t, n.authId!))[0].type, NotificationType.PLEDGE_CHARGED);
    const [org] = await t.rows<{ total_raised_cents: number }>("select total_raised_cents from verified_organizations where id = $1", [n.orgId]);
    assert.equal(Number(org.total_raised_cents), 10_000);

    // Redelivery: the ledger, the charge event and the receipt stay single.
    await handlePaymentIntentSucceeded(t.db, { stripe, stripeEventId, paymentIntent: succeeded(n) });
    assert.equal((await transactions(n.pledgeId)).length, 1);
    assert.equal((await events(n.pledgeId)).filter((e) => e.event_type === "later_charge_succeeded" && e.payload.stripe_event_id === stripeEventId).length, 1);
    assert.equal((await communications(n.pledgeId)).length, 1);
  });

  // On a SUCCESS the closure document is false (it claims nothing was charged), so the obligation is
  // RECORDED rather than discharged; the charge receipt still goes, because it is true.
  test("records that the closure notice is still owed when the charge succeeds on a closed nomination", async () => {
    const n = await backing(inFlight);
    await closeNomination(n);

    await handlePaymentIntentSucceeded(t.db, { stripe: fakeStripe().stripe, stripeEventId: `evt_${randomUUID()}`, paymentIntent: succeeded(n) });

    const [anomaly] = byReason(await events(n.pledgeId), "revocation_not_applied_charge_succeeded");
    assert.equal(anomaly.payload.pledging_closed, true);
    assert.equal(anomaly.payload.closure_notice_owed, true);
    assert.equal(anomaly.payload.closure_reason, "The show ended.");
    assert.match(anomaly.description, /has not been told pledging closed/);
    const kinds = (await communications(n.pledgeId)).map((c) => c.kind);
    assert.ok(kinds.includes("pledge_charge_succeeded"));
    assert.ok(!kinds.includes("pledge_pledging_closed"));
  });

  test("leaves the ordinary decline path alone when no revocation was requested", async () => {
    const n = await backing({ ...inFlight, revocation_requested_at: null });
    const stripeEventId = `evt_${randomUUID()}`;
    const { stripe } = fakeStripe();

    await handlePaymentIntentFailed(t.db, { stripe, stripeEventId, paymentIntent: declined(n) });

    const row = await pledge(n.pledgeId);
    assert.equal(row.status, "confirmed");
    assert.equal(row.conditional_status, "failed");
    assert.equal(row.latest_error_message, "Your card was declined.");
    assert.equal(row.conditional_payment_intent_id, n.intentId);
    const rows = await events(n.pledgeId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].event_type, "later_charge_failed");
    assert.equal(rows[0].payload.stripe_event_id, stripeEventId);
    assert.deepEqual(
      (await communications(n.pledgeId)).map((c) => c.kind),
      ["pledge_charge_failed"],
    );
    assert.equal((await notificationsTo(t, n.authId!))[0].type, NotificationType.PLEDGE_CHARGE_FAILED);

    // Redelivery: the ledger, the event and the per-attempt notice stay single.
    await handlePaymentIntentFailed(t.db, { stripe, stripeEventId, paymentIntent: declined(n) });
    assert.equal((await transactions(n.pledgeId)).length, 1);
    assert.equal((await events(n.pledgeId)).length, 1);
    assert.equal((await communications(n.pledgeId)).length, 1);
  });
});

/**
 * C1: WHOSE METADATA A REFUND CARRIES, a LIVE regression class (boosts are in production).
 * `refund.metadata` is EMPTY for a refund issued from the Stripe dashboard, the only kind of boost
 * refund that exists. Boost type and id live on the PaymentIntent and Stripe copies them onto the
 * Charge, so the resolver reads refund, then charge, then intent. And (I6) the `refund.*` events fire
 * on intent, failure and partial amounts, so a boost is marked refunded only by a SUCCEEDED refund
 * that covers the WHOLE charge.
 */
describe("refund metadata resolution", () => {
  async function boostRow(status = "paid") {
    const tag = randomUUID().slice(0, 8);
    const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: `show-${tag}` });
    const nomineeId = await t.insert("profiles", { slug: `guest-${tag}`, profile_type: "reserved" });
    const boostId = await t.insert("nomination_boosts", { podcast_id: podcastId, nominee_profile_id: nomineeId, amount_cents: 2500, status });
    return { boostId, tag };
  }
  const boostStatus = async (id: string) => (await t.rows<{ status: string }>("select status from nomination_boosts where id = $1", [id]))[0].status;
  const refund = (tag: string, over: Row = {}) =>
    ({ id: `re_${tag}`, amount: 2500, status: "succeeded", payment_intent: `pi_${tag}`, charge: `ch_${tag}`, metadata: {}, ...over }) as unknown as Stripe.Refund;
  // A FULLY refunded charge: `amount_refunded >= amount_captured` is what the old `charge.refunded` implied.
  const fullyRefunded = (tag: string, metadata: Row) => ({ id: `ch_${tag}`, metadata, amount_captured: 2500, amount_refunded: 2500 });

  test("marks the boost refunded from CHARGE metadata when the refund carries none, once under redelivery", async () => {
    const { boostId, tag } = await boostRow();
    const { stripe } = fakeStripe({ charge: fullyRefunded(tag, { type: "nomination_boost", boost_id: boostId }) });
    const stripeEventId = `evt_${randomUUID()}`;

    await handleRefundEvent(t.db, { stripe, stripeEventId, refund: refund(tag) });
    await handleRefundEvent(t.db, { stripe, stripeEventId, refund: refund(tag) });

    assert.equal(await boostStatus(boostId), "refunded");
  });

  test("falls back to PAYMENT INTENT metadata when the charge carries none", async () => {
    const { boostId, tag } = await boostRow();
    const { stripe } = fakeStripe({ charge: fullyRefunded(tag, {}), intent: { id: `pi_${tag}`, metadata: { type: "nomination_boost", boost_id: boostId } } });

    await handleRefundEvent(t.db, { stripe, stripeEventId: `evt_${randomUUID()}`, refund: refund(tag) });

    assert.equal(await boostStatus(boostId), "refunded");
  });

  // The charge is still read (to size the refund against the captured amount); the intent never is.
  test("uses the refund's own metadata when it has some, without resolving through the intent", async () => {
    const { boostId, tag } = await boostRow();
    const { stripe, calls } = fakeStripe({ charge: fullyRefunded(tag, {}) });

    await handleRefundEvent(t.db, { stripe, stripeEventId: `evt_${randomUUID()}`, refund: refund(tag, { metadata: { type: "nomination_boost", boost_id: boostId } }) });

    assert.equal(await boostStatus(boostId), "refunded");
    assert.ok(!calls.some((c) => c.startsWith("paymentIntents:")));
  });

  for (const status of ["pending", "failed"]) {
    test(`does NOT mark a boost refunded while the refund is ${status}`, async () => {
      const { boostId, tag } = await boostRow();
      const { stripe } = fakeStripe({ charge: fullyRefunded(tag, { type: "nomination_boost", boost_id: boostId }) });

      await handleRefundEvent(t.db, { stripe, stripeEventId: `evt_${randomUUID()}`, refund: refund(tag, { status }) });

      assert.equal(await boostStatus(boostId), "paid");
    });
  }

  test("does NOT mark a boost refunded on a PARTIAL refund, and says so in the log", async () => {
    const warnings = mock.method(console, "warn", () => {});
    try {
      const { boostId, tag } = await boostRow();
      const { stripe } = fakeStripe({ charge: { id: `ch_${tag}`, metadata: { type: "nomination_boost", boost_id: boostId }, amount_captured: 5000, amount_refunded: 2500 } });

      await handleRefundEvent(t.db, { stripe, stripeEventId: `evt_${randomUUID()}`, refund: refund(tag) });

      assert.equal(await boostStatus(boostId), "paid");
      const [message, detail] = warnings.mock.calls[0].arguments as [string, Row];
      assert.equal(message, "A boost refund did not cover the whole charge, so the boost was left alone:");
      assert.equal(detail.boostId, boostId);
    } finally {
      warnings.mock.restore();
    }
  });

  /**
   * Boosts have no events table and no anomaly surface, so a rejected write cannot be recorded
   * anywhere. It throws instead (the route answers non-2xx), the one place in the webhook where a
   * throw is right: nothing is written yet, so a Stripe redelivery can still fix it.
   */
  test("throws when the boost write is rejected, so Stripe retries it", async () => {
    const errors = mock.method(console, "error", () => {});
    try {
      const tag = randomUUID().slice(0, 8);
      // A boost id the column cannot hold: the UPDATE is rejected by the database.
      const { stripe } = fakeStripe({ charge: fullyRefunded(tag, { type: "nomination_boost", boost_id: "not-a-uuid" }) });

      await assert.rejects(handleRefundEvent(t.db, { stripe, stripeEventId: `evt_${randomUUID()}`, refund: refund(tag) }));

      assert.ok(errors.mock.calls.some((c) => c.arguments[0] === "A boost refund succeeded at Stripe and the boost row was not updated:" && (c.arguments[1] as Row).boostId === "not-a-uuid"));
    } finally {
      errors.mock.restore();
    }
  });

  /**
   * THE OTHER DIRECTION: a PLEDGE refund must never touch the boost table. The two paths share one
   * event family, so a resolver that guessed generously would write `refunded` onto boost rows.
   */
  test("a pledge refund goes to the pledge ledger, leaves nomination_boosts alone, and is single under redelivery", async () => {
    const n = await backing({ conditional_status: "charged", total_amount_cents: 2500 });
    const { boostId } = await boostRow();
    await t.insert("podcast_pledge_transactions", { pledge_id: n.pledgeId, transaction_type: "send_later_charge", amount_cents: 2500, status: "succeeded", stripe_payment_intent_id: `pi_${n.tag}` });
    const { stripe } = fakeStripe({ charge: { id: `ch_${n.tag}`, metadata: { type: "podcast_pledge", pledge_id: n.pledgeId } } });
    const stripeEventId = `evt_${randomUUID()}`;

    await handleRefundEvent(t.db, { stripe, stripeEventId, refund: refund(n.tag) });
    await handleRefundEvent(t.db, { stripe, stripeEventId, refund: refund(n.tag) });

    assert.equal(await boostStatus(boostId), "paid");
    const refunds = (await transactions(n.pledgeId)).filter((r) => r.transaction_type === "refund");
    assert.equal(refunds.length, 1);
    assert.equal(refunds[0].stripe_refund_id, `re_${n.tag}`);
    assert.equal(refunds[0].status, "succeeded");
    const row = await pledge(n.pledgeId);
    assert.equal(row.status, "refunded");
    assert.equal(row.conditional_status, "refunded");
    assert.ok(row.refunded_at);
    assert.equal((await events(n.pledgeId)).filter((e) => e.event_type === "refund_issued").length, 1);
  });

  // A refund we cannot classify falls through to the pledge path, which finds nothing and returns, loudly.
  test("degrades to a no-op when neither the charge nor the intent can be read", async () => {
    const errors = mock.method(console, "error", () => {});
    try {
      const { boostId, tag } = await boostRow();
      const { stripe } = fakeStripe({ charge: new Error("no such charge"), intent: new Error("no such intent") });

      await handleRefundEvent(t.db, { stripe, stripeEventId: `evt_${randomUUID()}`, refund: refund(tag) });

      assert.equal(await boostStatus(boostId), "paid");
      const logged = errors.mock.calls.map((c) => c.arguments[0]);
      assert.ok(logged.includes("Could not read a refunded charge's metadata:"));
      assert.ok(logged.includes("Could not read a refunded payment intent's metadata:"));
      assert.ok(logged.includes("Refund could not be classified from refund, charge or payment intent metadata:"));
    } finally {
      errors.mock.restore();
    }
  });
});

/**
 * I1: THE REPLACEMENT CARD ARRIVING. `update-card` mints a SetupIntent stamped
 * `flow_phase: "card_replacement"`; until it was consumed, a fan added a card and the pledge kept the
 * exact one that had just declined.
 */
describe("setup_intent.succeeded with flow_phase card_replacement", () => {
  const replacement = (n: Awaited<ReturnType<typeof backing>>, paymentMethod: string | null = "pm_new") =>
    ({ id: `seti_${n.tag}`, payment_method: paymentMethod, metadata: { type: "podcast_pledge", pledge_id: n.pledgeId, flow_phase: "card_replacement" } }) as unknown as Stripe.SetupIntent;

  // NOT armed: the pledge is already confirmed, and the arming guard would have recorded an "ignored" anomaly.
  test("rewrites the saved card and clears the previous decline message, without moving the pair", async () => {
    const n = await backing({ conditional_status: "failed", latest_error_message: "Your card was declined." });

    await handleSetupIntentSucceeded(t.db, { stripe: fakeStripe().stripe, stripeEventId: `evt_${randomUUID()}`, setupIntent: replacement(n) });

    const row = await pledge(n.pledgeId);
    assert.equal(row.stripe_payment_method_id, "pm_new");
    assert.equal(row.latest_error_message, null);
    assert.equal(row.status, "confirmed");
    assert.equal(row.conditional_status, "failed");
    const [event] = byReason(await events(n.pledgeId), "card_replacement");
    assert.equal(event.payload.reaffirmation_still_required, false);
    assert.match(event.description, /terms are unchanged/);
  });

  /**
   * R3's STRICT DEFAULT. A card arriving is not the fan agreeing to anything: `update-card` writes no
   * consent row, and `reaffirmPledge` is the only clearer of this flag (clearing it here would make
   * the pledge chargeable with no new consent). Whether a fresh `usage: "off_session"` SetupIntent
   * constitutes a new cardholder agreement is the open counsel question; if it is ratified, THIS test
   * is the one that has to change, deliberately.
   */
  test("does NOT clear the re-affirmation flag, and tells the fan the terms still need confirming", async () => {
    const flaggedAt = "2026-08-01T00:00:00.000Z";
    const n = await backing({ reaffirmation_required_at: flaggedAt, reaffirmation_reason: "card_brand_changed" });

    await handleSetupIntentSucceeded(t.db, { stripe: fakeStripe().stripe, stripeEventId: `evt_${randomUUID()}`, setupIntent: replacement(n) });

    const row = await pledge(n.pledgeId);
    assert.equal(row.stripe_payment_method_id, "pm_new");
    assert.equal(new Date(row.reaffirmation_required_at as string).toISOString(), flaggedAt);
    assert.equal(row.reaffirmation_reason, "card_brand_changed");
    const [event] = byReason(await events(n.pledgeId), "card_replacement");
    assert.match(event.description, /still need to be confirmed/);
    assert.equal(event.payload.reaffirmation_still_required, true);
  });

  test("records an anomaly rather than a write when the setup carries no payment method", async () => {
    const n = await backing({ conditional_status: "failed" });

    await handleSetupIntentSucceeded(t.db, { stripe: fakeStripe().stripe, stripeEventId: `evt_${randomUUID()}`, setupIntent: replacement(n, null) });

    assert.equal((await pledge(n.pledgeId)).stripe_payment_method_id, n.paymentMethodId);
    const [anomaly] = byReason(await events(n.pledgeId), "card_replacement_without_payment_method");
    assert.equal(anomaly.payload.pledge_state_write_skipped, true);
    assert.equal(anomaly.payload.observed_status, "confirmed");
    assert.equal(anomaly.payload.observed_conditional_status, "failed");
  });

  test("a redelivered replacement is recorded once", async () => {
    const n = await backing({ conditional_status: "failed" });
    const stripeEventId = `evt_${randomUUID()}`;

    await handleSetupIntentSucceeded(t.db, { stripe: fakeStripe().stripe, stripeEventId, setupIntent: replacement(n) });
    await handleSetupIntentSucceeded(t.db, { stripe: fakeStripe().stripe, stripeEventId, setupIntent: replacement(n) });

    assert.equal((await pledge(n.pledgeId)).stripe_payment_method_id, "pm_new");
    assert.equal((await events(n.pledgeId)).length, 1);
  });
});

/**
 * M3: the card replacement mirrors `update-card`'s own gate. The claim refuses a settled pledge
 * regardless, so this is honesty rather than safety: a card written onto a revoked or charged pledge
 * changes nothing, and the timeline would show the fan doing something useful that was not.
 */
describe("card replacement on a pledge that can no longer use one", () => {
  test("records the refusal instead of writing the card", async () => {
    const n = await backing({ status: "canceled", conditional_status: "canceled" });
    const setupIntent = { id: `seti_${n.tag}`, payment_method: "pm_new", metadata: { type: "podcast_pledge", pledge_id: n.pledgeId, flow_phase: "card_replacement" } } as unknown as Stripe.SetupIntent;

    await handleSetupIntentSucceeded(t.db, { stripe: fakeStripe().stripe, stripeEventId: `evt_${randomUUID()}`, setupIntent });

    assert.equal((await pledge(n.pledgeId)).stripe_payment_method_id, n.paymentMethodId);
    const [refusal] = byReason(await events(n.pledgeId), "card_replacement_on_unreplaceable_pledge");
    assert.equal(refusal.payload.ignored, true);
    assert.equal(refusal.payload.observed_status, "canceled");
    assert.equal(refusal.payload.observed_conditional_status, "canceled");
  });
});
