// CHARGING A STORED CARD, RETRYING A DECLINE, REPLACING THE CARD (`services/pledges/charging.ts`,
// `recovery.ts`), on real rows with a recording Stripe double.
//
// The claim (`charge.ts` `claimPledgeForCharge`) is the ONLY thing that authorizes money: one
// transaction, the pledge `FOR UPDATE`, the refusal ladder, the attempt key reserved and the pair
// moved to `charging` together. Its ladder is pinned against the SQL function in
// pledgeMoneyParity.pglite.ts. What these services still decide, and this file proves: the switch
// refusal before anything, ownership before the claim, decline recovery before the claim, the claim
// before Stripe, the Stripe call built from the CLAIM'S OWN RETURN under the attempt key, and the
// three-way split on Stripe's answer: an intent is bound to its reservation; a DEFINITIVE decline
// settles the reservation `failed`; anything else (a timeout, a 5xx) leaves it `reserved` with no
// intent and the pledge `charging`, the table's encoding for "unknown", where no later run selects it.
// A replayed key is a REFUSAL, never a silent replay of an earlier intent.
//
// Moved from lib/pledging/__tests__/serviceChargeLater.test.ts, lib/pledging/__tests__/serviceRecovery.test.ts
// and services/pledges/__tests__/recovery.test.ts (supabase mocks). `npm run test:pglite`.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { podcastPledgeTransactions } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { PLEDGE_DECLINE_GRACE_DAYS } from "@/lib/pledging/copy";
import { computeCureDeadline } from "@/lib/pledging/renewal";
import { ChargeOutcomeUnknownError } from "@/services/pledges/attempts";
import { chargeLaterPledge, claimRefusalCode, restoreDeclinedPledgeForRetry } from "@/services/pledges/charging";
import { restorePendingPledgeReminders } from "@/services/pledges/communications";
import { prepareCardUpdateWith, prepareChargeRetryWith } from "@/services/pledges/recovery";
import { upsertPledgeTransaction } from "@/services/pledges/transactions";
import { createPledgeTestDb, daysFromNow, type PledgeTestDb } from "./_pledgeDb";
import { countRows, fakeStripe, hook, installFaultHooks, nomination, pledge, pledgeNow, refusalOf, setConfig, stranger, switches } from "./_pledgeScenario";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
  await installFaultHooks(t);
});

const attempts = (pledgeId: string) =>
  t.rows<{ purpose: string; attempt_key: string; status: string; stripe_intent_id: string | null }>(
    "select purpose, attempt_key, status, stripe_intent_id from podcast_pledge_charge_attempts where pledge_id = $1 order by created_at, ctid",
    [pledgeId],
  );

const decline = () => Object.assign(new Error("Your card was declined"), { type: "StripeCardError", decline_code: "insufficient_funds" });
const transport = () => Object.assign(new Error("socket hang up"), { type: "StripeConnectionError" });

/** A chargeable pledge (episode confirmed, card on file, consent current) of a fresh backer. */
async function chargeable(over: Record<string, unknown> = {}, opts: { confirmed?: boolean } = {}) {
  const n = await nomination(t, { confirmed: opts.confirmed ?? true });
  const p = await pledge(t, n, over);
  return { n, ...p, contract: { id: p.pledgeId, current_consent_id: p.consentId } };
}

describe("chargeLaterPledge", () => {
  /** R7: with charging off this refusal is what every caller gets, before the claim or Stripe. */
  test("refuses pledge_charging_disabled when charging is off, before claiming or calling Stripe", async () => {
    await switches(t, { charging: false });
    const p = await chargeable({ conditional_status: "scheduled_for_charge" });
    const s = fakeStripe();
    assert.equal((await refusalOf(chargeLaterPledge(t.db, s.stripe, p.contract, randomUUID()))).code, "pledge_charging_disabled");
    assert.equal(s.calls.length, 0);
    assert.deepEqual([(await pledgeNow(t, p.pledgeId)).conditional_status, (await attempts(p.pledgeId)).length], ["scheduled_for_charge", 0]);
  });

  test("requires an attempt key, before claiming or calling Stripe", async () => {
    await switches(t);
    const p = await chargeable();
    const s = fakeStripe();
    await assert.rejects(chargeLaterPledge(t.db, s.stripe, p.contract, ""), /attempt key is required/i);
    assert.equal(s.calls.length, 0);
    assert.equal((await attempts(p.pledgeId)).length, 0);
  });

  test("takes the claim BEFORE Stripe: when Stripe is called the pledge is charging and the key is reserved", async () => {
    await switches(t);
    const p = await chargeable();
    const key = randomUUID();
    let atCall: { conditional: unknown; reservations: Awaited<ReturnType<typeof attempts>> } | null = null;
    const s = fakeStripe({
      onCreate: async () => {
        atCall = { conditional: (await pledgeNow(t, p.pledgeId)).conditional_status, reservations: await attempts(p.pledgeId) };
      },
    });
    await chargeLaterPledge(t.db, s.stripe, p.contract, key);
    assert.deepEqual(atCall, { conditional: "charging", reservations: [{ purpose: "conditional_charge", attempt_key: key, status: "reserved", stripe_intent_id: null }] });
  });

  /** Guard 1 (S10): the consent the caller believes is operative is passed; a moved pointer refuses. */
  test("passes the consent it believes is operative: a superseded one refuses consent_superseded and Stripe is never called", async () => {
    await switches(t);
    const p = await chargeable();
    const s = fakeStripe();
    const error = await refusalOf(chargeLaterPledge(t.db, s.stripe, { id: p.pledgeId, current_consent_id: randomUUID() }, randomUUID()));
    assert.deepEqual([error.code, error.details?.claim], ["consent_superseded", "consent_superseded"]);
    assert.equal(s.calls.length, 0);
  });

  /** THE STRIPE CALL IS BUILT FROM THE CLAIM'S RETURN, keyed by the attempt key (not a counter two runs compute alike). */
  test("charges the amount and card the claim returned, off-session, keyed by the attempt key", async () => {
    await switches(t);
    const p = await chargeable({ total_amount_cents: 2500, fee_cents: 125, send_later_amount_cents: 2000, send_now_amount_cents: 500, conditional_charge_attempt_count: 2 });
    const key = randomUUID();
    const s = fakeStripe();
    await chargeLaterPledge(t.db, s.stripe, p.contract, key);
    const [call] = s.called("paymentIntents.create");
    assert.deepEqual(
      { ...call.params, metadata: undefined },
      { amount: 2000, currency: "usd", customer: `cus_${p.n.tag}`, payment_method: `pm_${p.n.tag}`, off_session: true, confirm: true, metadata: undefined },
    );
    assert.deepEqual(call.params.metadata, { type: "podcast_pledge", flow_phase: "conditional_charge", pledge_id: p.pledgeId, attempt_count: "3", attempt_key: key });
    assert.deepEqual(call.options, { idempotencyKey: key });
  });

  /** The reservation is the CLAIM's: a second one here would split the attempt across two statements. */
  test("binds the new intent to the claim's one reservation", async () => {
    await switches(t);
    const p = await chargeable();
    const key = randomUUID();
    const intent = await chargeLaterPledge(t.db, fakeStripe().stripe, p.contract, key);
    assert.deepEqual(await attempts(p.pledgeId), [{ purpose: "conditional_charge", attempt_key: key, status: "reserved", stripe_intent_id: intent.id }]);
  });

  test("a claim refusal throws its code with the claim's own, and Stripe is never called", async () => {
    await switches(t);
    const p = await chargeable({}, { confirmed: false });
    const s = fakeStripe();
    const error = await refusalOf(chargeLaterPledge(t.db, s.stripe, p.contract, randomUUID()));
    assert.deepEqual([error.code, error.details?.claim], ["episode_not_confirmed", "episode_not_confirmed"]);
    assert.equal(s.calls.length, 0);
  });

  /**
   * A REPLAYED KEY IS A REFUSAL, not a silent replay: retrieving the intent a key already made would
   * answer a question nobody can answer when that key's outcome is unknown.
   */
  test("refuses a replayed attempt key instead of returning the earlier intent", async () => {
    await switches(t);
    const first = await chargeable();
    const second = await chargeable();
    const key = randomUUID();
    await chargeLaterPledge(t.db, fakeStripe().stripe, first.contract, key);
    const s = fakeStripe();
    assert.equal((await refusalOf(chargeLaterPledge(t.db, s.stripe, second.contract, key))).code, "attempt_key_conflict");
    // The same pledge again is already settled, not charged twice.
    assert.equal((await refusalOf(chargeLaterPledge(t.db, s.stripe, first.contract, key))).code, "charge_already_settled");
    assert.equal(s.calls.length, 0);
    assert.equal((await attempts(first.pledgeId)).length, 1);
  });

  /**
   * A refusal the build does not know (the ladder grew a guard) is still a refusal, and does not
   * borrow a neighbouring code that might be false about this pledge; the switch reads by its pledging name.
   */
  test("an unknown claim refusal maps to charge_refused, the switch to pledge_charging_disabled", () => {
    assert.equal(claimRefusalCode("some_future_guard"), "charge_refused");
    assert.equal(claimRefusalCode("charging_disabled"), "pledge_charging_disabled");
    assert.equal(claimRefusalCode("attempt_key_conflict"), "attempt_key_conflict");
  });

  /**
   * A FAILED CLAIM IS NOT A REFUSAL: a database fault is the absence of an answer about the pledge.
   * It throws unconverted, the claim's transaction rolls back, and Stripe is never called.
   */
  test("a database failure inside the claim throws (not a refusal) and leaves the pledge as it was", async () => {
    await switches(t);
    const p = await chargeable();
    await hook(t, p.pledgeId, "attempt_insert");
    const s = fakeStripe();
    await assert.rejects(chargeLaterPledge(t.db, s.stripe, p.contract, randomUUID()), (error: unknown) => !isAppError(error));
    assert.equal(s.calls.length, 0);
    const row = await pledgeNow(t, p.pledgeId);
    assert.deepEqual([row.conditional_status, row.conditional_charge_attempt_count, (await attempts(p.pledgeId)).length], ["active", 0, 0]);
  });

  /** No usable card is never a Stripe call with an undefined customer: the claim refuses first. */
  test("a pledge with no saved card refuses pledge_state_not_chargeable without calling Stripe", async () => {
    await switches(t);
    const p = await chargeable({ stripe_payment_method_id: null });
    const s = fakeStripe();
    assert.equal((await refusalOf(chargeLaterPledge(t.db, s.stripe, p.contract, randomUUID()))).code, "pledge_state_not_chargeable");
    assert.equal(s.calls.length, 0);
  });

  describe("the Stripe outcome", () => {
    test("a DEFINITIVE decline settles the reservation failed and rethrows the decline itself", async () => {
      await switches(t);
      const p = await chargeable();
      const key = randomUUID();
      const declined = decline();
      const s = fakeStripe({ onCreate: () => { throw declined; } });
      await assert.rejects(chargeLaterPledge(t.db, s.stripe, p.contract, key), (error: unknown) => error === declined);
      assert.deepEqual(await attempts(p.pledgeId), [{ purpose: "conditional_charge", attempt_key: key, status: "failed", stripe_intent_id: null }]);
    });

    /**
     * A timeout is not a decline: Stripe may have charged, so writing `failed` would invite a retry of
     * a charge that went through. The reservation stays reserved with no intent, the pledge charging,
     * and the original error rides as the cause.
     */
    test("an indeterminate transport error leaves the reservation RESERVED and raises unknown, with its cause", async () => {
      await switches(t);
      const p = await chargeable();
      const key = randomUUID();
      const cause = transport();
      const s = fakeStripe({ onCreate: () => { throw cause; } });
      await assert.rejects(
        chargeLaterPledge(t.db, s.stripe, p.contract, key),
        (error: unknown) => error instanceof ChargeOutcomeUnknownError && error.reason === "transport" && error.attemptKey === key && error.cause === cause,
      );
      assert.deepEqual(await attempts(p.pledgeId), [{ purpose: "conditional_charge", attempt_key: key, status: "reserved", stripe_intent_id: null }]);
      assert.equal((await pledgeNow(t, p.pledgeId)).conditional_status, "charging");
    });
  });
});

/** The deadline as the retry computes it (Imp-1: one implementation, the date the decline email names). */
const deadlineFor = (expiresAt: string, declinedAt: string) => computeCureDeadline({ declinedAt, expiresAt }).deadline;

describe("restoreDeclinedPledgeForRetry (§8.2)", () => {
  async function declined(over: Record<string, unknown> = {}, opts: { confirmed?: boolean } = {}) {
    const p = await chargeable({ conditional_status: "failed", ...over }, opts);
    const row = await pledgeNow(t, p.pledgeId);
    const subject = { id: p.pledgeId, podcast_id: p.n.podcastId, nominee_profile_id: p.n.nomineeId, status: "confirmed", conditional_status: "failed" };
    return { ...p, expiresAt: (row.expires_at as Date).toISOString(), subject };
  }
  const justNow = () => new Date().toISOString();

  test("restores the staging marker on a declined pledge inside its deadline", async () => {
    const d = await declined();
    assert.deepEqual(await restoreDeclinedPledgeForRetry(t.db, d.subject, justNow(), deadlineFor(d.expiresAt, justNow())), { restored: true });
    assert.equal((await pledgeNow(t, d.pledgeId)).conditional_status, "scheduled_for_charge");
  });

  test("refuses a pledge that is not declined, without touching the row", async () => {
    const d = await declined({ conditional_status: "active" });
    const outcome = await restoreDeclinedPledgeForRetry(t.db, { ...d.subject, conditional_status: "active" }, justNow(), deadlineFor(d.expiresAt, justNow()));
    assert.deepEqual(outcome, { restored: false, reason: "pledge_not_declined" });
    assert.equal((await pledgeNow(t, d.pledgeId)).conditional_status, "active");
  });

  test("refuses once the grace window has passed", async () => {
    const d = await declined();
    const longAgo = daysFromNow(-(PLEDGE_DECLINE_GRACE_DAYS + 1));
    assert.deepEqual(await restoreDeclinedPledgeForRetry(t.db, d.subject, longAgo, deadlineFor(d.expiresAt, longAgo)), { restored: false, reason: "grace_window_closed" });
    assert.equal((await pledgeNow(t, d.pledgeId)).conditional_status, "failed");
  });

  /** S23: the row's own expiry bounds the deadline when it falls first (a renewed pledge makes the constant a lie). */
  test("takes the row's expiry when it falls before the grace end", async () => {
    const past = daysFromNow(-1 / 1440);
    const d = await declined({ expires_at: past });
    assert.deepEqual(await restoreDeclinedPledgeForRetry(t.db, d.subject, justNow(), deadlineFor(past, justNow())), { restored: false, reason: "grace_window_closed" });
  });

  /** Checking the episode FIRST stops a refused claim leaving a `scheduled_for_charge` marker no confirmation backs. */
  test("refuses when the nomination's episode is not confirmed, without touching the row", async () => {
    const d = await declined({}, { confirmed: false });
    assert.deepEqual(await restoreDeclinedPledgeForRetry(t.db, d.subject, justNow(), deadlineFor(d.expiresAt, justNow())), { restored: false, reason: "episode_not_confirmed" });
    assert.equal((await pledgeNow(t, d.pledgeId)).conditional_status, "failed");
  });

  /** THE GUARD IS IN THE UPDATE: a caller that read a stale "declined" matches no row, and that is a lost race, not a restore. */
  test("reports a lost race when the row is no longer declined, and leaves it alone", async () => {
    const d = await declined();
    await t.pg.query("update podcast_pledges set conditional_status = 'active' where id = $1", [d.pledgeId]);
    assert.deepEqual(await restoreDeclinedPledgeForRetry(t.db, d.subject, justNow(), deadlineFor(d.expiresAt, justNow())), { restored: false, reason: "lost_race" });
    assert.equal((await pledgeNow(t, d.pledgeId)).conditional_status, "active");
  });

  /** Imp-1: the date enforced is exactly the date computeCureDeadline returns (the one the fan is told). */
  test("enforces exactly computeCureDeadline's date: curable before it, refused once it has passed", async () => {
    const declinedAt = daysFromNow(-3);
    const expiresAt = daysFromNow(1);
    const { deadline, boundedByExpiry } = computeCureDeadline({ declinedAt, expiresAt });
    assert.equal(boundedByExpiry, true);
    assert.equal(new Date(deadline).getTime(), new Date(expiresAt).getTime());
    const open = await declined({ expires_at: expiresAt });
    assert.deepEqual(await restoreDeclinedPledgeForRetry(t.db, open.subject, declinedAt, deadlineFor(expiresAt, declinedAt)), { restored: true });
    const passed = daysFromNow(-1 / 1440);
    const closed = await declined({ expires_at: passed });
    assert.deepEqual(await restoreDeclinedPledgeForRetry(t.db, closed.subject, declinedAt, deadlineFor(passed, declinedAt)), { restored: false, reason: "grace_window_closed" });
  });

  test("treats an unparseable decline timestamp as a closed window rather than an open one", async () => {
    const d = await declined();
    assert.deepEqual(await restoreDeclinedPledgeForRetry(t.db, d.subject, "not-a-date", deadlineFor(d.expiresAt, justNow())), { restored: false, reason: "grace_window_closed" });
    assert.equal((await pledgeNow(t, d.pledgeId)).conditional_status, "failed");
  });
});

describe("prepareChargeRetryWith", () => {
  /** A declined pledge of a fresh backer, its decline on the ledger `declinedDaysAgo` ago. */
  async function declinedPledge(over: Record<string, unknown> = {}, { declinedDaysAgo = 1, confirmed = true }: { declinedDaysAgo?: number | null; confirmed?: boolean } = {}) {
    const p = await chargeable({ conditional_status: "failed", ...over }, { confirmed });
    if (declinedDaysAgo !== null) {
      await t.insert("podcast_pledge_transactions", { pledge_id: p.pledgeId, transaction_type: "send_later_charge", amount_cents: 10_000, status: "failed", created_at: daysFromNow(-declinedDaysAgo) });
    }
    return { ...p, retry: (stripe: ReturnType<typeof fakeStripe>["stripe"], profileId: string = p.n.backerId, pledgeId: string = p.pledgeId) => prepareChargeRetryWith(t.db, stripe, { profileId, pledgeId }) };
  }

  test("refuses pledge_charging_disabled and touches nothing when charging is off", async () => {
    await switches(t, { charging: false });
    const p = await declinedPledge();
    const s = fakeStripe();
    assert.equal((await refusalOf(p.retry(s.stripe))).code, "pledge_charging_disabled");
    assert.equal(s.calls.length, 0);
    assert.equal((await pledgeNow(t, p.pledgeId)).conditional_status, "failed");
  });

  /** OWNERSHIP: the claim authorizes the charge, not the caller, so the row is read by backer first. */
  test("refuses a pledge that is not the caller's before the restore or the claim", async () => {
    await switches(t);
    const p = await declinedPledge();
    const s = fakeStripe();
    assert.equal((await refusalOf(p.retry(s.stripe, await stranger(t)))).code, "pledge_not_found");
    assert.equal((await pledgeNow(t, p.pledgeId)).conditional_status, "failed");
    assert.equal((await attempts(p.pledgeId)).length, 0);
    assert.equal(s.calls.length, 0);
  });

  test("a failed ownership read is a failure, not a refusal", async () => {
    await switches(t);
    const p = await declinedPledge();
    await assert.rejects(p.retry(fakeStripe().stripe, p.n.backerId, "not-a-uuid"), (error: unknown) => !isAppError(error));
  });

  test("restores a declined pledge, claims it, charges what the claim returned under its key, and binds the intent", async () => {
    await switches(t);
    const p = await declinedPledge({ total_amount_cents: 2500, fee_cents: 125, send_later_amount_cents: 2000, send_now_amount_cents: 500 });
    const s = fakeStripe();
    const intent = await p.retry(s.stripe);
    assert.deepEqual(intent, { client_secret: "secret_payment", pledge_id: p.pledgeId, intent_type: "payment" });
    const [call] = s.called("paymentIntents.create");
    const key = call.options?.idempotencyKey;
    assert.equal(typeof key, "string");
    assert.deepEqual(
      { amount: call.params.amount, customer: call.params.customer, payment_method: call.params.payment_method, setup_future_usage: call.params.setup_future_usage },
      { amount: 2000, customer: `cus_${p.n.tag}`, payment_method: `pm_${p.n.tag}`, setup_future_usage: "off_session" },
    );
    assert.deepEqual(call.params.metadata, { type: "podcast_pledge", flow_phase: "conditional_charge_retry", pledge_id: p.pledgeId, attempt_count: "1", attempt_key: key });
    const [reservation] = await attempts(p.pledgeId);
    assert.equal(reservation.attempt_key, key);
    const row = await pledgeNow(t, p.pledgeId);
    assert.equal(reservation.stripe_intent_id, row.conditional_payment_intent_id);
    // The claim ran after the restore: a failed pledge is not claimable, a scheduled one is.
    assert.equal(row.conditional_status, "charging");
  });

  /** The grace window is anchored on the failed charge's own ledger row, not `updated_at` (which every write moves). */
  test("anchors the cure deadline on the decline's ledger timestamp, not on the row's updated_at", async () => {
    await switches(t);
    // The row was written just now; its decline, on the ledger, a day past the grace period.
    const p = await declinedPledge({}, { declinedDaysAgo: PLEDGE_DECLINE_GRACE_DAYS + 1 });
    assert.equal((await refusalOf(p.retry(fakeStripe().stripe))).code, "pledge_grace_window_closed");
    // No decline on the ledger: the anchor falls back to the row's own timestamp, so the window is open.
    const fresh = await declinedPledge({}, { declinedDaysAgo: null });
    assert.equal((await fresh.retry(fakeStripe().stripe)).intent_type, "payment");
  });

  test("a closed recovery refuses before the claim: the grace window, or the episode no longer confirmed", async () => {
    await switches(t);
    const late = await declinedPledge({}, { declinedDaysAgo: PLEDGE_DECLINE_GRACE_DAYS + 1 });
    const unconfirmed = await declinedPledge({}, { confirmed: false });
    const s = fakeStripe();
    assert.equal((await refusalOf(late.retry(s.stripe))).code, "pledge_grace_window_closed");
    assert.equal((await refusalOf(unconfirmed.retry(s.stripe))).code, "episode_not_confirmed");
    for (const p of [late, unconfirmed]) {
      assert.equal((await pledgeNow(t, p.pledgeId)).conditional_status, "failed");
      assert.equal((await attempts(p.pledgeId)).length, 0);
    }
    assert.equal(s.calls.length, 0);
  });

  test("a pledge that is not declined skips recovery and goes straight to the claim", async () => {
    await switches(t);
    const p = await declinedPledge({ conditional_status: "scheduled_for_charge" }, { declinedDaysAgo: PLEDGE_DECLINE_GRACE_DAYS + 1 });
    assert.equal((await p.retry(fakeStripe().stripe)).intent_type, "payment");
    assert.equal((await pledgeNow(t, p.pledgeId)).conditional_status, "charging");
  });

  test("a claim refusal carries the claim's code and Stripe is never called", async () => {
    await switches(t);
    const s = fakeStripe();
    const noCard = await declinedPledge({ conditional_status: "scheduled_for_charge", stripe_payment_method_id: null });
    const error = await refusalOf(noCard.retry(s.stripe));
    assert.deepEqual([error.code, error.details?.claim], ["pledge_state_not_chargeable", "pledge_state_not_chargeable"]);
    // The claim's own fail-closed read of the settings (the switch row says on, the budget is unreadable).
    const p = await declinedPledge({ conditional_status: "scheduled_for_charge" });
    await setConfig(t, "pledge_charge_settings", "{nope");
    const warn = console.warn;
    const warned: string[] = [];
    console.warn = (line: unknown) => void warned.push(String(line));
    const switchedOff = await refusalOf(p.retry(s.stripe)).finally(() => {
      console.warn = warn;
    });
    assert.ok(warned.some((line) => line.includes("no readable maxAttempts")));
    assert.deepEqual([switchedOff.code, switchedOff.details?.claim], ["pledge_charging_disabled", "charging_disabled"]);
    assert.equal(s.calls.length, 0);
  });

  /** No client secret for an intent the pledge has no record of: confirming it would charge an unrecorded attempt. */
  test("never hands back a client secret when the pledge-state write fails after the intent exists", async () => {
    await switches(t);
    const p = await declinedPledge();
    const s = fakeStripe({ onCreate: () => hook(t, p.pledgeId, "pledge_write") });
    const error = await refusalOf(p.retry(s.stripe));
    assert.equal(error.code, "retry_intent_created_pledge_state_write_failed");
    const [reservation] = await attempts(p.pledgeId);
    assert.deepEqual(
      { pledgeId: error.details?.pledgeId, paymentIntentId: error.details?.paymentIntentId, attemptKey: error.details?.attemptKey },
      { pledgeId: p.pledgeId, paymentIntentId: reservation.stripe_intent_id, attemptKey: reservation.attempt_key },
    );
  });

  test("a DEFINITIVE decline settles the reservation and rethrows the decline raw", async () => {
    await switches(t);
    const p = await declinedPledge();
    const declined = decline();
    await assert.rejects(p.retry(fakeStripe({ onCreate: () => { throw declined; } }).stripe), (error: unknown) => error === declined);
    assert.equal((await attempts(p.pledgeId))[0].status, "failed");
  });

  test("a transport failure leaves the reservation RESERVED: charge_outcome_unknown", async () => {
    await switches(t);
    const p = await declinedPledge();
    const error = await refusalOf(p.retry(fakeStripe({ onCreate: () => { throw transport(); } }).stripe));
    const [reservation] = await attempts(p.pledgeId);
    assert.deepEqual([error.code, error.details?.attemptKey], ["charge_outcome_unknown", reservation.attempt_key]);
    assert.ok(error.cause instanceof ChargeOutcomeUnknownError);
    assert.deepEqual([reservation.status, reservation.stripe_intent_id], ["reserved", null]);
  });
});

describe("prepareCardUpdateWith", () => {
  async function cardPledge(over: Record<string, unknown> = {}) {
    const p = await chargeable(over);
    return { ...p, update: (stripe: ReturnType<typeof fakeStripe>["stripe"], profileId: string = p.n.backerId) => prepareCardUpdateWith(t.db, stripe, { profileId, pledgeId: p.pledgeId }) };
  }

  /** SAVING, not charging: a fan can fix their card while charging is paused. */
  test("is gated on saving, not on charging", async () => {
    const p = await cardPledge();
    await switches(t, { saving: false, charging: true });
    assert.equal((await refusalOf(p.update(fakeStripe().stripe))).code, "pledge_saving_disabled");
    await switches(t, { saving: true, charging: false });
    assert.equal((await p.update(fakeStripe().stripe)).intent_type, "setup");
  });

  test("refuses a pledge that is not the caller's, reserving nothing", async () => {
    await switches(t);
    const p = await cardPledge();
    const s = fakeStripe();
    assert.equal((await refusalOf(p.update(s.stripe, await stranger(t)))).code, "pledge_not_found");
    assert.equal(await countRows(t, "podcast_pledge_charge_attempts", p.pledgeId), 0);
    assert.equal(s.calls.length, 0);
  });

  test("refuses when the row says the card cannot be replaced, or there is no customer", async () => {
    await switches(t);
    const s = fakeStripe();
    assert.equal((await refusalOf((await cardPledge({ conditional_status: "charged" })).update(s.stripe))).code, "pledge_card_not_replaceable");
    assert.equal((await refusalOf((await cardPledge({ stripe_customer_id: null })).update(s.stripe))).code, "pledge_missing_customer");
    assert.equal(s.calls.length, 0);
  });

  test("reserves a setup attempt, then a SetupIntent under that key marked card_replacement", async () => {
    await switches(t);
    const p = await cardPledge();
    const s = fakeStripe();
    const intent = await p.update(s.stripe);
    const row = await pledgeNow(t, p.pledgeId);
    assert.deepEqual(intent, { client_secret: "secret_setup", pledge_id: p.pledgeId, intent_type: "setup", expires_at: (row.expires_at as Date).toISOString() });
    const [reservation] = await attempts(p.pledgeId);
    const [call] = s.called("setupIntents.create");
    assert.deepEqual([reservation.purpose, reservation.status], ["setup", "reserved"]);
    assert.deepEqual(call.options, { idempotencyKey: reservation.attempt_key });
    assert.deepEqual(
      { customer: call.params.customer, usage: call.params.usage, metadata: call.params.metadata },
      { customer: `cus_${p.n.tag}`, usage: "off_session", metadata: { type: "podcast_pledge", flow_phase: "card_replacement", pledge_id: p.pledgeId, attempt_key: reservation.attempt_key } },
    );
  });
});

/**
 * I8 + Imp-2: PUT BACK THE DORMANT REMINDERS A CONFIRMATION RETIRED. Only the pledge's CURRENT consent's
 * rows (renew, confirm, withdraw leaves BOTH consents' rows canceled and future-dated, and the
 * superseded ones are frozen naming the pre-renewal expiry), only the window kinds (another kind was
 * canceled for its own reason), only moments still ahead (a past one would go out immediately,
 * "closes in 14 days" about a window closing sooner).
 */
describe("restorePendingPledgeReminders", () => {
  async function withReminders() {
    const n = await nomination(t);
    const p = await pledge(t, n);
    const oldConsent = p.consentId as string;
    const current = await t.insert("podcast_pledge_consents", { pledge_id: p.pledgeId, consent_text_version: "2.0", consent_text: "t", consent_text_hash: "h", consent_render_snapshot: {} });
    await t.pg.query("update podcast_pledges set current_consent_id = $1 where id = $2", [current, p.pledgeId]);
    const comm = (label: string, consentId: string, kind: string, status: string, due: string) =>
      t.insert("podcast_pledge_communications", {
        pledge_id: p.pledgeId,
        consent_id: consentId,
        kind,
        status,
        next_attempt_at: due,
        last_error: "the pledge changed",
        idempotency_key: `${label}-${randomUUID()}`,
        recipient_email: n.backerEmail,
        template_key: label,
        template_version: "1",
        subject: "s",
        body_html: "h",
        body_text: "t",
        render_snapshot: {},
        content_hash: "c",
      });
    await comm("renewal", current, "pledge_renewal_reminder", "canceled", daysFromNow(10));
    await comm("lapse", current, "pledge_expired", "canceled", daysFromNow(20));
    await comm("past", current, "pledge_renewal_reminder", "canceled", daysFromNow(-1));
    await comm("other-kind", current, "pledge_affirmed", "canceled", daysFromNow(10));
    await comm("superseded", oldConsent, "pledge_renewal_reminder", "canceled", daysFromNow(10));
    await comm("pending", current, "pledge_renewal_reminder", "pending", daysFromNow(10));
    return p.pledgeId;
  }
  const states = (pledgeId: string) =>
    t.rows<{ template_key: string; status: string; last_error: string | null }>("select template_key, status, last_error from podcast_pledge_communications where pledge_id = $1 order by template_key", [pledgeId]);

  test("restores only the current consent's future-dated window rows that were canceled", async () => {
    const pledgeId = await withReminders();
    assert.equal(await restorePendingPledgeReminders(t.db, pledgeId), 2);
    assert.deepEqual(await states(pledgeId), [
      { template_key: "lapse", status: "pending", last_error: null },
      { template_key: "other-kind", status: "canceled", last_error: "the pledge changed" },
      { template_key: "past", status: "canceled", last_error: "the pledge changed" },
      { template_key: "pending", status: "pending", last_error: "the pledge changed" },
      { template_key: "renewal", status: "pending", last_error: null },
      { template_key: "superseded", status: "canceled", last_error: "the pledge changed" },
    ]);
  });

  /** A row speaks FOR a consent; with none current, reviving one would revive content nobody affirmed. */
  test("restores nothing when the pledge has no current consent", async () => {
    const pledgeId = await withReminders();
    await t.pg.query("update podcast_pledges set current_consent_id = null where id = $1", [pledgeId]);
    const before = await states(pledgeId);
    assert.equal(await restorePendingPledgeReminders(t.db, pledgeId), 0);
    assert.deepEqual(await states(pledgeId), before);
  });
});

/**
 * Imp-3: THE REFUND ROW CARRIES THE CHARGE IT REFUNDS, on the update paths as well as the insert, so
 * the webhook's per-charge cumulative scoping holds on a multi-leg pledge. Backfill-if-null, never
 * overwrite: the stored intent is what the row was written against.
 */
describe("upsertPledgeTransaction carries the payment intent", () => {
  async function refundCase(existingIntent: string | null | "none") {
    const n = await nomination(t);
    const { pledgeId } = await pledge(t, n);
    const refundId = `re_${randomUUID().slice(0, 8)}`;
    if (existingIntent !== "none") {
      await t.insert("podcast_pledge_transactions", { pledge_id: pledgeId, transaction_type: "refund", amount_cents: 500, status: "pending", stripe_refund_id: refundId, stripe_payment_intent_id: existingIntent });
    }
    const input = { pledgeId, transactionType: "refund" as const, amountCents: 500, status: "succeeded" as const, stripeRefundId: refundId, stripePaymentIntentId: "pi_later" };
    const ledger = () => t.rows<{ status: string; stripe_payment_intent_id: string | null }>("select status, stripe_payment_intent_id from podcast_pledge_transactions where pledge_id = $1", [pledgeId]);
    return { pledgeId, refundId, input, ledger };
  }

  /** The admin-then-webhook sequence: the later `refund.updated` must not lose the intent. */
  test("backfills the intent onto a row that has none", async () => {
    const c = await refundCase(null);
    await upsertPledgeTransaction(t.db, c.input);
    assert.deepEqual(await c.ledger(), [{ status: "succeeded", stripe_payment_intent_id: "pi_later" }]);
  });

  test("never overwrites an intent already stored", async () => {
    const c = await refundCase("pi_original");
    await upsertPledgeTransaction(t.db, c.input);
    assert.deepEqual(await c.ledger(), [{ status: "succeeded", stripe_payment_intent_id: "pi_original" }]);
  });

  /**
   * THE READ-THEN-INSERT RACE: the read finds nothing, a concurrent writer inserts the refund row, this
   * insert loses on the refund index, and the retry updates the winner's row, backfilling the intent there
   * too. The concurrent insert is queued on the connection right before this call's insert executes.
   */
  test("backfills through the conflict-retry path too", async () => {
    const c = await refundCase("none");
    let raced = false;
    const racing = new Proxy(t.db, {
      get(target, prop) {
        if (prop === "insert" && !raced) {
          raced = true;
          void t.pg.query(
            "insert into podcast_pledge_transactions (pledge_id, transaction_type, amount_cents, status, stripe_refund_id) values ($1, 'refund', 500, 'pending', $2)",
            [c.pledgeId, c.refundId],
          );
          return (table: typeof podcastPledgeTransactions) => target.insert(table);
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as Db;
    await upsertPledgeTransaction(racing, c.input);
    assert.equal(raced, true);
    assert.deepEqual(await c.ledger(), [{ status: "succeeded", stripe_payment_intent_id: "pi_later" }]);
  });

  test("writes the intent on a fresh insert", async () => {
    const c = await refundCase("none");
    await upsertPledgeTransaction(t.db, c.input);
    assert.deepEqual(await c.ledger(), [{ status: "succeeded", stripe_payment_intent_id: "pi_later" }]);
  });
});
