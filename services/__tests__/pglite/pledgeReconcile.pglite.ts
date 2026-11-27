// S8: THE STUCK-`pending` RECONCILER (`services/pledges/reconcile.ts`) and the backer's status reads
// built on it (`pledgeStatusWith`, `pledgeOutcomeWith`). When the webhook never arrived, the truth is
// read back off Stripe and applied, with only the writes the webhook would have made: the pure
// send-now row is left alone (its (confirmed, none) pair is illegal) and the anomaly recorded once; a
// conditional row reconciles to (confirmed, active); the arm-once guard holds without its caller's
// early return. `backerProfileId` is the ownership filter: a fan reconciles only their own pledge,
// null (an admin) means "do not filter", never "no owner". Moved from
// lib/pledging/__tests__/serviceReconcile.test.ts and the pledge-status cases of
// services/pledges/__tests__/flowServices.test.ts (supabase mocks). `npm run test:pglite`.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { isAppError } from "@/lib/errors";
import { reconcilePendingPledge } from "@/services/pledges/reconcile";
import { pledgeOutcomeWith, pledgeStatusWith } from "@/services/pledges/pledgeStatus";
import { createPledgeTestDb, type PledgeTestDb } from "./_pledgeDb";
import { fakeStripe, nomination, pledge, pledgeNow, refusalOf, stranger } from "./_pledgeScenario";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
});

/** A pending pledge of a fresh backer, `now`/`later` cents, paid through an immediate intent unless `setup` is given. */
async function stuck(now: number, later: number, { setup = false, over = {} }: { setup?: boolean; over?: Record<string, unknown> } = {}) {
  const n = await nomination(t);
  const intent = `${setup ? "seti" : "pi"}_${randomUUID().slice(0, 8)}`;
  const { pledgeId } = await pledge(
    t,
    n,
    {
      status: "pending",
      conditional_status: "none",
      total_amount_cents: now + later,
      send_now_amount_cents: now,
      send_later_amount_cents: later,
      fee_cents: 100,
      stripe_payment_method_id: null,
      ...(setup ? { stripe_setup_intent_id: intent } : { immediate_payment_intent_id: intent }),
      ...over,
    },
    { consent: false },
  );
  return { n, pledgeId, intent };
}

const events = (pledgeId: string) => t.rows<{ event_type: string; payload: Record<string, unknown> }>("select event_type, payload from podcast_pledge_events where pledge_id = $1 order by created_at, ctid", [pledgeId]);
const ledger = (pledgeId: string) =>
  t.rows<{ transaction_type: string; status: string; amount_cents: number; stripe_payment_intent_id: string }>(
    "select transaction_type, status, amount_cents, stripe_payment_intent_id from podcast_pledge_transactions where pledge_id = $1",
    [pledgeId],
  );
const pair = async (pledgeId: string) => {
  const row = await pledgeNow(t, pledgeId);
  return [row.status, row.conditional_status];
};

describe("reconcilePendingPledge", () => {
  test("leaves a pure send-now row untouched, still records the money, and records the anomaly", async () => {
    const s = await stuck(500, 0);
    const answer = await reconcilePendingPledge(t.db, fakeStripe().stripe, { pledgeId: s.pledgeId, backerProfileId: s.n.backerId });
    assert.deepEqual(answer, { status: "pending", conditional_status: "none" });
    assert.deepEqual(await pair(s.pledgeId), ["pending", "none"]);
    assert.deepEqual(await ledger(s.pledgeId), [{ transaction_type: "send_now_charge", status: "succeeded", amount_cents: 500, stripe_payment_intent_id: s.intent }]);
    const [event] = await events(s.pledgeId);
    assert.deepEqual([event.event_type, event.payload.pledge_state_write_skipped], ["send_now_charge_succeeded", true]);
  });

  test("does not repeat the anomaly event (or the money) on a second reconcile", async () => {
    const s = await stuck(500, 0);
    for (let i = 0; i < 2; i += 1) await reconcilePendingPledge(t.db, fakeStripe().stripe, { pledgeId: s.pledgeId, backerProfileId: s.n.backerId });
    assert.equal((await events(s.pledgeId)).length, 1);
    assert.equal((await ledger(s.pledgeId)).length, 1);
    assert.deepEqual(await pair(s.pledgeId), ["pending", "none"]);
  });

  test("reconciles a conditional row to (confirmed, active), with its card, its timeline and the cause's totals", async () => {
    const s = await stuck(500, 2000);
    const answer = await reconcilePendingPledge(t.db, fakeStripe().stripe, { pledgeId: s.pledgeId, backerProfileId: s.n.backerId });
    assert.deepEqual(answer, { status: "confirmed", conditional_status: "active" });
    const row = await pledgeNow(t, s.pledgeId);
    assert.deepEqual([row.status, row.conditional_status, row.stripe_payment_method_id], ["confirmed", "active", "pm_from_intent"]);
    assert.deepEqual((await events(s.pledgeId)).map((e) => e.event_type).sort(), ["later_portion_activated", "send_now_charge_succeeded"]);
    const [org] = await t.rows<{ total_raised_cents: number; total_backers_count: number }>("select total_raised_cents, total_backers_count from verified_organizations where id = $1", [s.n.orgId]);
    assert.deepEqual([Number(org.total_raised_cents), org.total_backers_count], [500, 1]);
  });

  test("reconciles a 0/100 pledge, the shape D1 guarantees", async () => {
    const s = await stuck(0, 2500);
    await reconcilePendingPledge(t.db, fakeStripe().stripe, { pledgeId: s.pledgeId, backerProfileId: s.n.backerId });
    assert.deepEqual(await pair(s.pledgeId), ["confirmed", "active"]);
  });

  test("leaves the row untouched when Stripe reports the intent is not succeeded", async () => {
    const s = await stuck(0, 2500);
    await reconcilePendingPledge(t.db, fakeStripe({ paymentIntent: { status: "requires_payment_method" } }).stripe, { pledgeId: s.pledgeId, backerProfileId: s.n.backerId });
    assert.deepEqual(await pair(s.pledgeId), ["pending", "none"]);
    assert.equal((await ledger(s.pledgeId)).length, 0);
  });

  /**
   * S8's point: an ADMIN can reconcile somebody else's stuck pledge. A given backer filters; a null
   * one does not filter at all (a filter on null would match no row and call the pledge missing).
   */
  test("filters by backer when one is given, and not at all when it is null", async () => {
    const s = await stuck(0, 2500);
    const stripe = fakeStripe();
    assert.equal(await reconcilePendingPledge(t.db, stripe.stripe, { pledgeId: s.pledgeId, backerProfileId: await stranger(t) }), null);
    assert.equal(stripe.calls.length, 0);
    assert.deepEqual(await pair(s.pledgeId), ["pending", "none"]);
    assert.deepEqual(await reconcilePendingPledge(t.db, stripe.stripe, { pledgeId: s.pledgeId, backerProfileId: null }), { status: "confirmed", conditional_status: "active" });
  });

  describe("the arm-once guard on the setup-intent branch", () => {
    test("arms a (pending, none) draft", async () => {
      const s = await stuck(0, 2500, { setup: true });
      await reconcilePendingPledge(t.db, fakeStripe().stripe, { pledgeId: s.pledgeId, backerProfileId: s.n.backerId });
      const row = await pledgeNow(t, s.pledgeId);
      assert.deepEqual([row.status, row.conditional_status, row.stripe_payment_method_id], ["confirmed", "active", "pm_from_setup"]);
      assert.deepEqual((await events(s.pledgeId)).map((e) => e.event_type), ["later_portion_activated"]);
    });

    /**
     * The guard must not depend on its caller: (confirmed, active) is legal from every state, so this
     * write could revive a settled pledge. The pair CHECK (and the reconciler's own early return) keep
     * such a row from existing today, so the CHECK is lifted for this one row to prove the guard alone.
     */
    test("does not revive a pledge whose conditional leg is already armed, and records why", async () => {
      const [check] = await t.rows<{ def: string }>("select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'podcast_pledges_status_pair_check'");
      await t.pg.exec("alter table podcast_pledges drop constraint podcast_pledges_status_pair_check");
      const s = await stuck(0, 2500, { setup: true, over: { conditional_status: "active" } });
      try {
        await reconcilePendingPledge(t.db, fakeStripe().stripe, { pledgeId: s.pledgeId, backerProfileId: s.n.backerId });
        assert.deepEqual(await pair(s.pledgeId), ["pending", "active"]);
        const [event] = await events(s.pledgeId);
        assert.deepEqual([event.payload.ignored, event.payload.reason], [true, "pledge_is_not_an_unarmed_draft"]);
      } finally {
        await t.pg.query("delete from podcast_pledges where id = $1", [s.pledgeId]);
        await t.pg.exec(`alter table podcast_pledges add constraint podcast_pledges_status_pair_check ${check.def}`);
      }
    });
  });
});

describe("pledgeStatusWith", () => {
  /** THE OWNERSHIP FILTER IS THE POINT: reconciling by pledge id alone could touch a stranger's row. */
  test("reconciles only the backer's own pledge and reports the row the reconciler left", async () => {
    const s = await stuck(0, 2500, { setup: true });
    const stripe = fakeStripe();
    assert.equal((await refusalOf(pledgeStatusWith(t.db, stripe.stripe, { pledgeId: s.pledgeId, profileId: await stranger(t) }))).code, "pledge_not_found");
    assert.equal(stripe.calls.length, 0);
    assert.deepEqual(await pair(s.pledgeId), ["pending", "none"]);
    assert.deepEqual(await pledgeStatusWith(t.db, stripe.stripe, { pledgeId: s.pledgeId, profileId: s.n.backerId }), {
      status: "confirmed",
      conditional_status: "active",
      latest_transaction_status: undefined,
      retry_required: false,
    });
  });

  test("reports retry_required from the row and the latest ledger status", async () => {
    const n = await nomination(t);
    const { pledgeId } = await pledge(t, n, { conditional_status: "failed" });
    await t.insert("podcast_pledge_transactions", { pledge_id: pledgeId, transaction_type: "send_later_charge", amount_cents: 10_000, status: "failed" });
    const status = await pledgeStatusWith(t.db, fakeStripe().stripe, { pledgeId, profileId: n.backerId });
    assert.deepEqual([status.retry_required, status.latest_transaction_status], [true, "failed"]);
  });

  test("an unknown pledge is pledge_not_found; a failing Stripe read propagates unconverted", async () => {
    const s = await stuck(0, 2500);
    assert.equal((await refusalOf(pledgeStatusWith(t.db, fakeStripe().stripe, { pledgeId: randomUUID(), profileId: s.n.backerId }))).code, "pledge_not_found");
    const down = new Error("connect ECONNREFUSED 10.0.0.1");
    await assert.rejects(pledgeStatusWith(t.db, fakeStripe({ retrieveThrows: down }).stripe, { pledgeId: s.pledgeId, profileId: s.n.backerId }), (error: unknown) => error === down && !isAppError(error));
  });
});

describe("pledgeOutcomeWith", () => {
  test("waits while the webhook has not confirmed, scoped to the backer's own pledge", async () => {
    const s = await stuck(0, 2500, { setup: true });
    const pending = fakeStripe({ setupIntent: { status: "requires_payment_method" } }).stripe;
    assert.deepEqual(await pledgeOutcomeWith(t.db, pending, { pledgeId: s.pledgeId, profileId: s.n.backerId }), { kind: "waiting" });
    assert.equal((await refusalOf(pledgeOutcomeWith(t.db, pending, { pledgeId: s.pledgeId, profileId: await stranger(t) }))).code, "pledge_not_found");
  });

  test("reads the backer's contract once confirmed, and calls a failure on either axis failed", async () => {
    const n = await nomination(t);
    const { pledgeId } = await pledge(t, n);
    const outcome = await pledgeOutcomeWith(t.db, fakeStripe().stripe, { pledgeId, profileId: n.backerId });
    assert.equal(outcome.kind, "confirmed");
    assert.equal(outcome.kind === "confirmed" && outcome.pledge.id, pledgeId);
    for (const over of [{ conditional_status: "failed" }, { status: "failed", conditional_status: "failed" }]) {
      const m = await nomination(t);
      const p = await pledge(t, m, over);
      assert.deepEqual(await pledgeOutcomeWith(t.db, fakeStripe().stripe, { pledgeId: p.pledgeId, profileId: m.backerId }), { kind: "failed" });
    }
  });

  test("an unknown pledge is pledge_not_found; a read that throws propagates unconverted", async () => {
    const s = await stuck(0, 2500);
    assert.equal((await refusalOf(pledgeOutcomeWith(t.db, fakeStripe().stripe, { pledgeId: randomUUID(), profileId: s.n.backerId }))).code, "pledge_not_found");
    await assert.rejects(pledgeOutcomeWith(t.db, fakeStripe().stripe, { pledgeId: "not-a-uuid", profileId: s.n.backerId }), (error: unknown) => !isAppError(error));
  });
});
