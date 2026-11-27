// REVOCATION IS THE PROMISE (D6): `/terms` §6.4, `/privacy` §5.3 and the hashed consent sentence all
// say a backer can revoke until the episode is confirmed and nothing is charged. So what can and
// cannot fail `revokePledge` is the whole of this file: anything AFTER the operative write that is
// allowed to throw would tell a fan their pledge is still live when it is not; anything BEFORE it
// must throw, because then the pledge really is untouched. Ownership is this service's job (the row
// write takes an actor for attribution, not authorization). Refusals carry the row's state, from
// which the action picks the sentence: "Nothing was charged" only where it is true.
// Moved from lib/pledging/__tests__/serviceRevoke.test.ts and services/pledges/__tests__/revokePledge.test.ts
// (supabase mocks) onto real rows. The row write itself is pinned against `revoke_pledge` in
// pledgeMoneyParity.pglite.ts. `npm run test:pglite`.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { isAppError } from "@/lib/errors";
import { revocationUnavailableMessage } from "@/lib/errors/pledging";
import { revokePledge } from "@/services/pledges/revokePledge";
import { createPledgeTestDb, daysFromNow, type PledgeTestDb } from "./_pledgeDb";
import {
  countRows,
  hook,
  installFaultHooks,
  nomination,
  notificationsFor,
  pledge,
  pledgeNow,
  refusalOf,
  stranger,
  switches,
  withLoggedErrors,
} from "./_pledgeScenario";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
  await installFaultHooks(t);
});

/** A live pledge of a fresh backer, with one dormant renewal reminder on its current consent. */
async function live(over: Record<string, unknown> = {}) {
  const n = await nomination(t);
  const p = await pledge(t, n, over);
  await t.insert("podcast_pledge_communications", {
    pledge_id: p.pledgeId,
    consent_id: p.consentId,
    kind: "pledge_renewal_reminder",
    status: "pending",
    next_attempt_at: daysFromNow(5),
    idempotency_key: randomUUID(),
    recipient_email: n.backerEmail,
    template_key: "pledge_renewal_reminder",
    template_version: "1",
    subject: "s",
    body_html: "h",
    body_text: "t",
    render_snapshot: {},
    content_hash: "c",
  });
  return { n, ...p, revoke: () => revokePledge(t.db, { profileId: n.backerId, pledgeId: p.pledgeId }) };
}

const events = (pledgeId: string) => t.rows<{ event_type: string; payload: Record<string, unknown> }>("select event_type, payload from podcast_pledge_events where pledge_id = $1", [pledgeId]);
const comms = (pledgeId: string) => t.rows<{ kind: string; status: string }>("select kind, status from podcast_pledge_communications where pledge_id = $1 order by kind", [pledgeId]);

describe("revokePledge: the revocation", () => {
  test("revokes BOTH axes, answers the row and the outcome, records its event and retires the dormant reminders", async () => {
    await switches(t);
    const p = await live();
    const result = await p.revoke();
    assert.equal(result.outcome, "revoked");
    // Both axes: a revoked pledge reading (confirmed, canceled) would give "is this revoked" two answers.
    assert.deepEqual([result.pledge.status, result.pledge.conditional_status], ["canceled", "canceled"]);
    const row = await pledgeNow(t, p.pledgeId);
    assert.deepEqual([row.status, row.conditional_status], ["canceled", "canceled"]);
    assert.ok(row.cancelled_at && row.revocation_requested_at);
    assert.deepEqual((await events(p.pledgeId)).map((e) => e.event_type), ["later_charge_canceled"]);
    assert.deepEqual(await comms(p.pledgeId), [{ kind: "pledge_renewal_reminder", status: "canceled" }]);
  });

  test("with receipts off the confirmation is reported disabled and nothing is written to the outbox", async () => {
    await switches(t, { communications: false });
    const p = await live();
    const result = await p.revoke();
    assert.deepEqual(result.receipt, { status: "disabled" });
    assert.equal((await comms(p.pledgeId)).filter((c) => c.kind === "pledge_revoked").length, 0);
  });

  test("with receipts on the confirmation is written, and the in-app row goes to the backer's Supabase user", async () => {
    await switches(t, { communications: true });
    const p = await live();
    const result = await p.revoke();
    assert.deepEqual(result.receipt, { status: "enqueued" });
    assert.ok((await comms(p.pledgeId)).some((c) => c.kind === "pledge_revoked" && c.status === "pending"));
    const [notification] = await notificationsFor(t, p.pledgeId);
    assert.deepEqual([notification.type, notification.to], ["PLEDGE_REVOKED", p.n.backerAuthId]);
  });

  test("a second revocation of a revoked pledge answers success (a double submit never says it failed)", async () => {
    await switches(t);
    const p = await live();
    await p.revoke();
    const again = await p.revoke();
    assert.equal(again.outcome, "revoked");
  });

  /**
   * A CHARGE WAS IN FLIGHT: money may already have moved, so neither "revoked" nor "failed" is true.
   * The request is recorded and the third answer returned, before any receipt.
   */
  test("mid-charge: the request is recorded, the pledge stays charging, and no receipt or notification is written", async () => {
    await switches(t, { communications: true });
    const p = await live({ conditional_status: "charging" });
    const result = await p.revoke();
    assert.deepEqual([result.outcome, result.receipt.status], ["revocation_requested", "suppressed"]);
    const row = await pledgeNow(t, p.pledgeId);
    assert.equal(row.conditional_status, "charging");
    assert.ok(row.revocation_requested_at);
    const [event] = await events(p.pledgeId);
    assert.deepEqual([event.event_type, event.payload.revocation_requested], ["later_charge_canceled", true]);
    assert.equal((await comms(p.pledgeId)).filter((c) => c.kind === "pledge_revoked").length, 0);
    assert.equal((await notificationsFor(t, p.pledgeId)).length, 0);
  });
});

describe("revokePledge: refusals", () => {
  /**
   * OWNERSHIP FIRST. Someone else's pledge is answered exactly as a missing one, and the row is
   * never reached.
   */
  test("someone else's pledge, or an unknown one, is pledge_not_found and nothing changes", async () => {
    await switches(t);
    const p = await live();
    const other = await stranger(t);
    assert.equal((await refusalOf(revokePledge(t.db, { profileId: other, pledgeId: p.pledgeId }))).code, "pledge_not_found");
    assert.equal((await refusalOf(revokePledge(t.db, { profileId: p.n.backerId, pledgeId: randomUUID() }))).code, "pledge_not_found");
    const row = await pledgeNow(t, p.pledgeId);
    assert.deepEqual([row.status, row.conditional_status, row.revocation_requested_at], ["confirmed", "active", null]);
    assert.equal(await countRows(t, "podcast_pledge_events", p.pledgeId), 0);
  });

  /**
   * THE HONESTY RULE ON THIS PATH. A state that cannot be revoked is a deterministic refusal carrying
   * the row's own conditional status; the action's sentence for it says "Nothing was charged" of a
   * draft, a revoked and an expired pledge, and NEVER of a charged, refunded or failed one.
   */
  const unrevocable: [string, Record<string, unknown>, string, boolean][] = [
    ["a draft", { status: "pending", conditional_status: "none" }, "none", true],
    ["a lapsed pledge", { status: "expired", conditional_status: "expired" }, "expired", true],
    ["an expired conditional leg", { conditional_status: "expired" }, "expired", true],
    ["a canceled conditional leg", { conditional_status: "canceled" }, "canceled", true],
    ["a charged pledge", { conditional_status: "charged" }, "charged", false],
    ["a refunded pledge", { status: "refunded", conditional_status: "refunded" }, "refunded", false],
    ["a refunded charge", { status: "refunded", conditional_status: "charged" }, "charged", false],
    ["a failed pledge", { status: "failed", conditional_status: "failed" }, "failed", false],
  ];
  for (const [label, over, state, nothingCharged] of unrevocable) {
    test(`${label} refuses revocation_not_available with state ${state}, and nothing changes`, async () => {
      await switches(t);
      const p = await live(over);
      const before = await pledgeNow(t, p.pledgeId);
      const error = await refusalOf(p.revoke());
      assert.equal(error.code, "revocation_not_available");
      assert.equal(error.details?.state, state);
      const sentence = revocationUnavailableMessage(error.details?.state);
      assert.equal(/Nothing was charged/.test(sentence), nothingCharged, sentence);
      assert.deepEqual(await pledgeNow(t, p.pledgeId), before);
      assert.equal(await countRows(t, "podcast_pledge_events", p.pledgeId), 0);
    });
  }

  test("the sentences no row reaches through this path keep the same rule, and an unknown state still gets one", () => {
    assert.match(revocationUnavailableMessage("scheduled_for_charge"), /queued for its charge/);
    assert.doesNotMatch(revocationUnavailableMessage("scheduled_for_charge"), /nothing was charged/i);
    assert.match(revocationUnavailableMessage("some_future_status"), /team@dlogos\.xyz/);
  });
});

describe("revokePledge: what may and may not fail it", () => {
  test("the reminder cancellation failing still answers revoked (the reminder stays as it was)", async () => {
    await switches(t);
    const p = await live();
    await hook(t, p.pledgeId, "comm_update");
    const { result, logged } = await withLoggedErrors(p.revoke);
    assert.equal(result.outcome, "revoked");
    assert.equal((await pledgeNow(t, p.pledgeId)).status, "canceled");
    assert.deepEqual(await comms(p.pledgeId), [{ kind: "pledge_renewal_reminder", status: "pending" }]);
    assert.ok(logged.includes("Cancelling dormant pledge reminders threw:"));
  });

  /** C6. The event is a record OF the revocation, not part of it. */
  test("the event write failing still answers revoked", async () => {
    await switches(t);
    const p = await live();
    await hook(t, p.pledgeId, "event_insert");
    const { result, logged } = await withLoggedErrors(p.revoke);
    assert.equal(result.outcome, "revoked");
    assert.equal((await pledgeNow(t, p.pledgeId)).status, "canceled");
    assert.equal(await countRows(t, "podcast_pledge_events", p.pledgeId), 0);
    assert.ok(logged.includes("Pledge revocation recorded but its event was not:"));
  });

  test("the receipt AND the in-app row failing still answer revoked, with the receipt reported failed", async () => {
    await switches(t, { communications: true });
    const p = await live();
    await hook(t, p.pledgeId, "comm_insert");
    await hook(t, p.pledgeId, "notification_insert");
    const { result, logged } = await withLoggedErrors(p.revoke);
    assert.deepEqual([result.outcome, result.receipt.status, result.pledge.status], ["revoked", "failed", "canceled"]);
    assert.equal((await comms(p.pledgeId)).filter((c) => c.kind === "pledge_revoked").length, 0);
    assert.equal((await notificationsFor(t, p.pledgeId)).length, 0);
    assert.ok(logged.includes("Pledge communication was not recorded:"));
    assert.ok(logged.some((line) => line.includes("PLEDGE_REVOKED insert failed")));
  });

  test("a receipt failure still lets the in-app notification run (guarded separately)", async () => {
    await switches(t, { communications: true });
    const p = await live();
    await hook(t, p.pledgeId, "comm_insert");
    const { result } = await withLoggedErrors(p.revoke);
    assert.equal(result.receipt.status, "failed");
    assert.equal((await notificationsFor(t, p.pledgeId)).length, 1);
  });

  test("a notification failure still leaves the revocation and its receipt reported", async () => {
    await switches(t, { communications: true });
    const p = await live();
    await hook(t, p.pledgeId, "notification_insert");
    const { result } = await withLoggedErrors(p.revoke);
    assert.deepEqual([result.outcome, result.receipt.status], ["revoked", "enqueued"]);
  });

  /**
   * The other side of the coin: a failure BEFORE the revocation lands must throw, unconverted, so
   * the action reports it ("try again" is then the truth). Nothing is recorded, because nothing happened.
   */
  test("the revocation write itself failing throws (not a refusal) and records nothing", async () => {
    await switches(t);
    const p = await live();
    await hook(t, p.pledgeId, "pledge_write");
    await assert.rejects(p.revoke(), (error: unknown) => !isAppError(error));
    const row = await pledgeNow(t, p.pledgeId);
    assert.deepEqual([row.status, row.conditional_status], ["confirmed", "active"]);
    assert.equal(await countRows(t, "podcast_pledge_events", p.pledgeId), 0);
  });

  /** A READ FAILURE IS NOT A MISSING PLEDGE: a statement error must not read as "we could not find that pledge". */
  test("a failed ownership read throws the read error rather than pledge_not_found", async () => {
    await switches(t);
    const p = await live();
    await assert.rejects(revokePledge(t.db, { profileId: p.n.backerId, pledgeId: "not-a-uuid" }), (error: unknown) => !isAppError(error));
  });
});
