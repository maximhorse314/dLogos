// The pledge ledger and the charge-attempt reservations on real rows (PGlite), with the real unique
// indexes producing the real 23505s. `npm run test:pglite`.
//
// LEDGER (`podcast_pledge_transactions`, `upsertPledgeTransaction`). Two unique indexes over two
// columns: `idx_podcast_pledge_transactions_refund` (table-wide over non-null refund ids) and
// `idx_podcast_pledge_transactions_payment_intent` (charge rows only, since `20260812100407`: a refund
// row records the intent of the charge it refunds). The read-then-insert race (R6) is resolved only
// for a conflict on the column being matched; a conflict on the OTHER index used to send the retry
// to a read that found nothing, so the webhook was redelivered forever and the admin refund answered
// a failure after the money had moved (C1). Every read and write by intent carries the index's own
// predicate, so a redelivery on a refunded pledge stays single-row and a retry cannot overwrite a
// charge row with a refund's values.
//
// RESERVATIONS (`podcast_pledge_charge_attempts`). The row that decides whether a Stripe intent may be
// created at all, keyed on a client-supplied attempt key. A key is never reused across pledges or
// purposes, and a claimed `conditional_charge` key with no intent id is an UNKNOWN outcome: replaying
// it after Stripe's idempotency window would be a second charge, so it refuses until reconciled.
import { before, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPledgeTestDb, pledgeRow, type PledgeTestDb } from "./_pledgeDb";
import type { Db } from "@/db/client";
import { upsertPledgeTransaction, type PledgeTransactionInput } from "@/services/pledges/transactions";
import { ChargeOutcomeUnknownError, markChargeAttemptFailed, recordChargeAttemptIntent, reserveChargeAttempt } from "@/services/pledges/attempts";
import { pgErrorCode, pgErrorText } from "@/services/pledges/rows";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
});

async function pledge(): Promise<string> {
  const tag = randomUUID().slice(0, 8);
  const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: `show-${tag}` });
  return t.insert("podcast_pledges", pledgeRow(podcastId));
}

const ledger = (pledgeId: string) =>
  t.rows<Record<string, unknown>>(
    "select id, transaction_type, amount_cents, status, stripe_payment_intent_id, stripe_refund_id from podcast_pledge_transactions where pledge_id = $1 order by created_at, ctid",
    [pledgeId],
  );

const txRow = (pledgeId: string, over: Record<string, unknown>) =>
  t.insert("podcast_pledge_transactions", { pledge_id: pledgeId, amount_cents: 5000, status: "succeeded", ...over });

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected a rejection");
}

/** The SQL statements run while `work` runs, so a test can prove the race it set up really happened. */
async function statements<T>(work: () => Promise<T>): Promise<{ result: T; sql: string[] }> {
  const sql: string[] = [];
  const original = t.pg.query.bind(t.pg);
  const recorder = (query: string, ...rest: unknown[]) => {
    sql.push(query);
    return (original as (q: string, ...r: unknown[]) => unknown)(query, ...rest);
  };
  (t.pg as unknown as { query: typeof recorder }).query = recorder;
  try {
    return { result: await work(), sql };
  } finally {
    (t.pg as unknown as { query: typeof original }).query = original;
  }
}

const inserts = (sql: string[]) => sql.filter((s) => /^insert into "podcast_pledge_transactions"/i.test(s)).length;

const refundInput = (pledgeId: string, over: Partial<PledgeTransactionInput> = {}): PledgeTransactionInput => ({
  pledgeId,
  transactionType: "refund",
  amountCents: 5000,
  status: "succeeded",
  stripePaymentIntentId: "pi_charge",
  stripeRefundId: `re_${randomUUID()}`,
  ...over,
});

const chargeInput = (pledgeId: string, over: Partial<PledgeTransactionInput> = {}): PledgeTransactionInput => ({
  pledgeId,
  transactionType: "send_later_charge",
  amountCents: 5000,
  status: "succeeded",
  stripePaymentIntentId: `pi_${randomUUID()}`,
  ...over,
});

describe("upsertPledgeTransaction: which unique index a 23505 came from (C1)", () => {
  test("two writers of one refund race: the loser updates the winner's row by refund id and backfills its intent", async () => {
    const pledgeId = await pledge();
    const refundId = `re_${randomUUID()}`;
    const { result, sql } = await statements(() =>
      Promise.all([
        upsertPledgeTransaction(t.db, refundInput(pledgeId, { stripeRefundId: refundId, stripePaymentIntentId: null })),
        upsertPledgeTransaction(t.db, refundInput(pledgeId, { stripeRefundId: refundId, stripePaymentIntentId: "pi_charge" })),
      ]),
    );
    // Both read nothing and both inserted: the second insert hit the refund index for real.
    assert.equal(inserts(sql), 2);
    assert.equal(result[0].id, result[1].id);
    const rows = await ledger(pledgeId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].stripe_refund_id, refundId);
    // The winner was written without the intent; the retry filled it, so the row is not half-written.
    assert.equal(rows[0].stripe_payment_intent_id, "pi_charge");
  });

  test("a refund-keyed write whose conflict is on the PAYMENT-INTENT index rethrows instead of retrying", async () => {
    const pledgeId = await pledge();
    const intent = `pi_${randomUUID()}`;
    const chargeId = await txRow(pledgeId, { transaction_type: "send_later_charge", stripe_payment_intent_id: intent, amount_cents: 7000 });
    // Keyed by refund id (it carries one), but a charge row: it collides with the charge on the intent index.
    const error = await rejection(
      upsertPledgeTransaction(t.db, chargeInput(pledgeId, { stripePaymentIntentId: intent, stripeRefundId: `re_${randomUUID()}`, amountCents: 1 })),
    );
    assert.equal(pgErrorCode(error), "23505");
    assert.match(pgErrorText(error), /idx_podcast_pledge_transactions_payment_intent/);
    // No retry wrote anything: the charge row is exactly as it was.
    const rows = await ledger(pledgeId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, chargeId);
    assert.equal(rows[0].amount_cents, 7000);
  });

  test("two writers of one charge race: the loser updates the winner's row by payment intent", async () => {
    const pledgeId = await pledge();
    const intent = `pi_${randomUUID()}`;
    const { result, sql } = await statements(() =>
      Promise.all([
        upsertPledgeTransaction(t.db, chargeInput(pledgeId, { stripePaymentIntentId: intent, status: "pending" })),
        upsertPledgeTransaction(t.db, chargeInput(pledgeId, { stripePaymentIntentId: intent, status: "succeeded" })),
      ]),
    );
    assert.equal(inserts(sql), 2);
    assert.equal(result[0].id, result[1].id);
    const rows = await ledger(pledgeId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "succeeded");
  });

  test("a non-unique-violation write error rethrows without a retry", async () => {
    const error = await rejection(upsertPledgeTransaction(t.db, chargeInput(randomUUID())));
    assert.equal(pgErrorCode(error), "23503");
  });
});

describe("upsertPledgeTransaction: charge-type scoping (20260812100407)", () => {
  test("a refunded pledge's charge redelivery updates the charge row and leaves the refund sharing its intent alone", async () => {
    const pledgeId = await pledge();
    const intent = `pi_${randomUUID()}`;
    const chargeId = await txRow(pledgeId, { transaction_type: "send_later_charge", stripe_payment_intent_id: intent, status: "pending" });
    const refundId = await txRow(pledgeId, { transaction_type: "refund", stripe_payment_intent_id: intent, stripe_refund_id: `re_${randomUUID()}`, amount_cents: 2500 });

    const row = await upsertPledgeTransaction(t.db, chargeInput(pledgeId, { stripePaymentIntentId: intent, status: "succeeded" }));

    assert.equal(row.id, chargeId);
    const rows = await ledger(pledgeId);
    assert.equal(rows.length, 2);
    assert.equal(rows.find((r) => r.id === chargeId)?.status, "succeeded");
    const refund = rows.find((r) => r.id === refundId);
    assert.equal(refund?.transaction_type, "refund");
    assert.equal(refund?.amount_cents, 2500);
  });

  test("a charge race on a refunded pledge updates only the charge row, never the refund sharing its intent", async () => {
    const pledgeId = await pledge();
    const intent = `pi_${randomUUID()}`;
    const refundId = await txRow(pledgeId, { transaction_type: "refund", stripe_payment_intent_id: intent, stripe_refund_id: `re_${randomUUID()}`, amount_cents: 2500 });
    const { result, sql } = await statements(() =>
      Promise.all([
        upsertPledgeTransaction(t.db, chargeInput(pledgeId, { stripePaymentIntentId: intent, amountCents: 5000 })),
        upsertPledgeTransaction(t.db, chargeInput(pledgeId, { stripePaymentIntentId: intent, amountCents: 5000, status: "failed" })),
      ]),
    );
    assert.equal(inserts(sql), 2);
    assert.equal(result[0].id, result[1].id);
    assert.notEqual(result[0].id, refundId);
    const rows = await ledger(pledgeId);
    assert.equal(rows.length, 2);
    const refund = rows.find((r) => r.id === refundId);
    assert.equal(refund?.transaction_type, "refund");
    assert.equal(refund?.status, "succeeded");
    assert.equal(refund?.amount_cents, 2500);
  });

  test("a refund redelivery is read by refund id alone (the refund index is table-wide), so it updates its own row", async () => {
    const pledgeId = await pledge();
    const refundId = `re_${randomUUID()}`;
    await txRow(pledgeId, { transaction_type: "send_later_charge", stripe_payment_intent_id: "pi_charge" });
    const existing = await txRow(pledgeId, { transaction_type: "refund", stripe_payment_intent_id: "pi_charge", stripe_refund_id: refundId, status: "pending" });

    const row = await upsertPledgeTransaction(t.db, refundInput(pledgeId, { stripeRefundId: refundId }));

    assert.equal(row.id, existing);
    const rows = await ledger(pledgeId);
    assert.equal(rows.length, 2);
    assert.equal(rows.find((r) => r.id === existing)?.status, "succeeded");
  });

  test("a stored intent is never overwritten by a redelivery carrying another one", async () => {
    const pledgeId = await pledge();
    const refundId = `re_${randomUUID()}`;
    const existing = await txRow(pledgeId, { transaction_type: "refund", stripe_payment_intent_id: "pi_original", stripe_refund_id: refundId });

    await upsertPledgeTransaction(t.db, refundInput(pledgeId, { stripeRefundId: refundId, stripePaymentIntentId: "pi_other" }));

    const [row] = await t.rows<{ stripe_payment_intent_id: string }>("select stripe_payment_intent_id from podcast_pledge_transactions where id = $1", [existing]);
    assert.equal(row.stripe_payment_intent_id, "pi_original");
  });
});

describe("upsertPledgeTransaction: read errors (C1b)", () => {
  /**
   * Two charge rows sharing an intent cannot exist under today's index, but rows written before it
   * can; reading them as "no row" sent the charge path into insert, 23505 and a throw. Reproduced by
   * lifting the index for the length of the test.
   */
  test("a dedupe read matching two rows raises instead of being treated as no row and inserting", async () => {
    const pledgeId = await pledge();
    const intent = `pi_${randomUUID()}`;
    const [index] = await t.rows<{ indexdef: string }>("select indexdef from pg_indexes where indexname = 'idx_podcast_pledge_transactions_payment_intent'");
    await t.pg.exec("drop index idx_podcast_pledge_transactions_payment_intent");
    try {
      await txRow(pledgeId, { transaction_type: "send_now_charge", stripe_payment_intent_id: intent });
      await txRow(pledgeId, { transaction_type: "send_later_charge", stripe_payment_intent_id: intent });

      const error = await rejection(upsertPledgeTransaction(t.db, chargeInput(pledgeId, { stripePaymentIntentId: intent })));

      assert.match((error as Error).message, /More than one pledge transaction matches/);
      assert.equal((await ledger(pledgeId)).length, 2);
    } finally {
      await t.pg.query("delete from podcast_pledge_transactions where pledge_id = $1", [pledgeId]);
      await t.pg.exec(index.indexdef);
    }
  });
});

describe("reserveChargeAttempt", () => {
  const attemptRow = (pledgeId: string, key: string, over: Record<string, unknown> = {}) =>
    t.insert("podcast_pledge_charge_attempts", { pledge_id: pledgeId, purpose: "setup", attempt_key: key, ...over });

  test("inserts a fresh reservation and reports it as new", async () => {
    const pledgeId = await pledge();
    const key = randomUUID();

    const reservation = await reserveChargeAttempt(t.db, { pledgeId, purpose: "setup", attemptKey: key });

    assert.equal(reservation.reused, false);
    assert.equal(reservation.stripe_intent_id, null);
    assert.equal(reservation.status, "reserved");
    const rows = await t.rows<Record<string, unknown>>("select pledge_id, purpose, status from podcast_pledge_charge_attempts where attempt_key = $1", [key]);
    assert.deepEqual(rows, [{ pledge_id: pledgeId, purpose: "setup", status: "reserved" }]);
  });

  test("a key already held reads the reservation back and reports it as reused", async () => {
    const pledgeId = await pledge();
    const key = randomUUID();
    await attemptRow(pledgeId, key, { stripe_intent_id: "seti_existing" });

    const reservation = await reserveChargeAttempt(t.db, { pledgeId, purpose: "setup", attemptKey: key });

    assert.equal(reservation.reused, true);
    assert.equal(reservation.stripe_intent_id, "seti_existing");
    assert.equal((await t.rows("select 1 from podcast_pledge_charge_attempts where attempt_key = $1", [key])).length, 1);
  });

  test("REFUSES a key held by another pledge: a client-supplied key must not reach another backer's intent", async () => {
    const key = randomUUID();
    await attemptRow(await pledge(), key, { stripe_intent_id: "seti_victim" });

    await assert.rejects(reserveChargeAttempt(t.db, { pledgeId: await pledge(), purpose: "setup", attemptKey: key }), /already in use/i);
  });

  test("REFUSES a key recorded against another purpose", async () => {
    const pledgeId = await pledge();
    const key = randomUUID();
    await attemptRow(pledgeId, key, { purpose: "conditional_charge", stripe_intent_id: "pi_1" });

    await assert.rejects(reserveChargeAttempt(t.db, { pledgeId, purpose: "setup", attemptKey: key }), /already in use/i);
  });

  /**
   * A held key with no intent id means an earlier attempt died between the reservation and the
   * Stripe call. Replaying a SetupIntent costs a duplicate card-setup object at worst; replaying a
   * charge after Stripe's ~24h idempotency window is a SECOND CHARGE, so the two purposes differ.
   */
  test("ALLOWS a setup reuse with no intent id, so the caller replays through Stripe idempotency", async () => {
    const pledgeId = await pledge();
    const key = randomUUID();
    await attemptRow(pledgeId, key);

    const reservation = await reserveChargeAttempt(t.db, { pledgeId, purpose: "setup", attemptKey: key });

    assert.equal(reservation.reused, true);
    assert.equal(reservation.stripe_intent_id, null);
  });

  test("REFUSES a conditional_charge reuse with no intent id: the outcome is unknown until reconciled", async () => {
    const pledgeId = await pledge();
    const key = randomUUID();
    await attemptRow(pledgeId, key, { purpose: "conditional_charge" });

    const error = await rejection(reserveChargeAttempt(t.db, { pledgeId, purpose: "conditional_charge", attemptKey: key }));

    assert.ok(error instanceof ChargeOutcomeUnknownError);
    assert.equal(error.reason, "unreconciled_reservation");
    assert.equal(error.attemptKey, key);
    assert.match(error.message, /reconcile against stripe/i);
  });

  test("still allows a conditional_charge reuse that recorded its intent", async () => {
    const pledgeId = await pledge();
    const key = randomUUID();
    await attemptRow(pledgeId, key, { purpose: "conditional_charge", stripe_intent_id: "pi_recorded" });

    const reservation = await reserveChargeAttempt(t.db, { pledgeId, purpose: "conditional_charge", attemptKey: key });

    assert.equal(reservation.reused, true);
    assert.equal(reservation.stripe_intent_id, "pi_recorded");
  });

  test("a write error that is not a conflict throws rather than being read as a reuse", async () => {
    const key = randomUUID();

    const error = await rejection(reserveChargeAttempt(t.db, { pledgeId: randomUUID(), purpose: "setup", attemptKey: key }));

    assert.match((error as Error).message, /Could not reserve a charge attempt/);
    assert.equal(pgErrorCode(error), "23503");
    assert.equal((await t.rows("select 1 from podcast_pledge_charge_attempts where attempt_key = $1", [key])).length, 0);
  });
});

describe("the reservation's bookkeeping writes", () => {
  /** A database whose every write throws, for the two writes that must never throw. */
  const brokenDb = { update: () => { throw new Error("write failed"); } } as unknown as Db;

  async function reserved() {
    const pledgeId = await pledge();
    const key = randomUUID();
    await t.insert("podcast_pledge_charge_attempts", { pledge_id: pledgeId, purpose: "setup", attempt_key: key });
    return key;
  }

  const attempt = async (key: string) =>
    (await t.rows<{ status: string; stripe_intent_id: string | null }>("select status, stripe_intent_id from podcast_pledge_charge_attempts where attempt_key = $1", [key]))[0];

  test("recordChargeAttemptIntent binds the intent id to the attempt key", async () => {
    const key = await reserved();
    await recordChargeAttemptIntent(t.db, key, "seti_123");
    assert.equal((await attempt(key)).stripe_intent_id, "seti_123");
  });

  test("recordChargeAttemptIntent does not throw when the write fails: the intent exists at Stripe either way", async () => {
    const errorLog = mock.method(console, "error", () => undefined);
    try {
      await recordChargeAttemptIntent(brokenDb, "key-1", "seti_123");
      assert.equal(errorLog.mock.callCount(), 1);
      assert.equal(errorLog.mock.calls[0].arguments[0], "Failed to record charge attempt intent");
      assert.deepEqual(Object.keys(errorLog.mock.calls[0].arguments[1] as object), ["attemptKey", "stripeIntentId", "error"]);
    } finally {
      errorLog.mock.restore();
    }
  });

  test("markChargeAttemptFailed settles the attempt as failed", async () => {
    const key = await reserved();
    await markChargeAttemptFailed(t.db, key);
    assert.equal((await attempt(key)).status, "failed");
  });

  test("markChargeAttemptFailed never throws: a bookkeeping write must not mask the real charge error", async () => {
    const errorLog = mock.method(console, "error", () => undefined);
    try {
      await markChargeAttemptFailed(brokenDb, "key-1");
      assert.equal(errorLog.mock.callCount(), 1);
      assert.equal(errorLog.mock.calls[0].arguments[0], "Failed to mark charge attempt failed");
    } finally {
      errorLog.mock.restore();
    }
  });
});
