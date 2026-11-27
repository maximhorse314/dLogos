// THE PLEDGE OUTBOX (D10) on real rows: every receipt and dormant reminder is a row in
// `podcast_pledge_communications`, rendered and frozen at write time, so the row IS the receipt.
// Ported from the supabase-mock jest suite; the pure half (idempotency keys, content hash, receipt
// contexts, the pledge-intrinsic guard) stays in lib/pledging/__tests__/pledgeCommunications.test.ts.
//
// The dormant-row model (§3.4) is why P4 needs no cron: a future-dated pending row is invisible to
// the drainer (`status = 'pending' AND next_attempt_at <= now()`) until its moment, then sends itself.
import { after, before, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { createPledgeTestDb, daysFromNow, pledgeRow, type PledgeTestDb } from "./_pledgeDb";
import {
  cancelPendingPledgeReminders,
  enqueuePledgeCommunication,
  recordPledgeCommunicationSafely,
  resolvePledgeRecipient,
  restorePendingPledgeReminders,
  schedulePledgeWindowCommunications,
} from "@/services/pledges/communications";
import { SUPPRESSION_NO_EMAIL, assertReminderContextIsPledgeIntrinsic, buildAffirmedReceiptContext, type PledgeCommunicationRecipient } from "@/lib/pledging/communications";
import { PLEDGE_LAPSE_NOTICE_MARGIN_DAYS } from "@/lib/pledging/copy";
import { renderPledgeCommunication } from "@/lib/pledging/emails";
import { pgErrorCode } from "@/services/pledges/rows";

let t: PledgeTestDb;

const DAY_MS = 24 * 60 * 60 * 1000;
const RECIPIENT: PledgeCommunicationRecipient = { email: "ada@example.com", name: "Ada Lovelace", profileId: null };

const AFFIRMED_ROW = {
  total_amount_cents: 2500,
  earmark_cents: 2375,
  fee_cents: 125,
  recipient_organization_name_snapshot: "Girls Who Code",
  podcast_name_snapshot: "The Joe Rogan Experience",
  guest_name_snapshot: "Michael Saylor",
  expires_at: "2026-11-04T03:00:00.000Z",
};

type CommRow = Record<string, unknown>;

async function setConfig(key: string, value: string | null) {
  await t.pg.query("delete from app_configs where key = $1", [key]);
  if (value !== null) await t.pg.query("insert into app_configs (key, value) values ($1, $2)", [key, value]);
}

before(async () => {
  t = await createPledgeTestDb([]);
  await setConfig("pledge_communications_enabled", "true");
});

/** A backer, a show, a confirmed pledge expiring with AFFIRMED_ROW, and `consents` consent rows on it. */
async function seedPledge(consents = 1) {
  const tag = randomUUID().slice(0, 8);
  const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: `show-${tag}` });
  const backerId = await t.insert("profiles", { email: `${tag}@x.test`, slug: `fan-${tag}`, first_name: "Ada", last_name: "Lovelace", profile_type: "user" });
  const pledgeId = await t.insert("podcast_pledges", pledgeRow(podcastId, { backer_id: backerId, expires_at: AFFIRMED_ROW.expires_at }));
  const consentIds: string[] = [];
  for (let i = 0; i < consents; i++) {
    consentIds.push(
      await t.insert("podcast_pledge_consents", { pledge_id: pledgeId, consent_text_version: "2.0", consent_text: "terms", consent_text_hash: "h", consent_render_snapshot: {} }),
    );
  }
  return { pledgeId, consentIds, backerId };
}

function affirmedInput(pledgeId: string, consentId: string, recipient: PledgeCommunicationRecipient = RECIPIENT) {
  return {
    pledgeId,
    consentId,
    recipient,
    render: {
      kind: "pledge_affirmed" as const,
      ctx: buildAffirmedReceiptContext(AFFIRMED_ROW, { recipientName: RECIPIENT.name, managePledgeUrl: "https://dlogos.xyz/pledges" }),
    },
  };
}

function scheduleInput(pledgeId: string, consentId: string, over: Partial<Parameters<typeof schedulePledgeWindowCommunications>[1]> = {}) {
  return {
    pledgeId,
    consentId,
    recipient: RECIPIENT,
    row: AFFIRMED_ROW,
    managePledgeUrl: "https://dlogos.xyz/pledges",
    // 90 days before the row's expiry, i.e. an ordinary same-day affirmation.
    affirmedAt: new Date(new Date(AFFIRMED_ROW.expires_at).getTime() - 90 * DAY_MS).toISOString(),
    ...over,
  };
}

/** The pledge's outbox rows, oldest due first. */
const commsOf = (pledgeId: string) =>
  t.rows<CommRow>("select * from podcast_pledge_communications where pledge_id = $1 order by next_attempt_at, idempotency_key", [pledgeId]);

const ms = (value: unknown) => new Date(value as string | Date).getTime();

/** The real database with one method replaced by a throw: a fault at exactly that statement. */
function failingAt(method: "select" | "insert" | "update", error: Error = new Error("statement failed")): Db {
  return new Proxy(t.db, {
    get(target, prop, receiver) {
      if (prop === method) {
        return () => {
          throw error;
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

describe("scheduling the window's emails", () => {
  test("enqueues three reminders and the lapse notice, each dated from the row's expiry", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    const scheduled = await schedulePledgeWindowCommunications(t.db, scheduleInput(pledgeId, consentIds[0]));

    assert.deepEqual(
      scheduled.map((s) => [s.kind, s.offsetDays, s.outcome]),
      [
        ["pledge_renewal_reminder", 14, "enqueued"],
        ["pledge_renewal_reminder", 7, "enqueued"],
        ["pledge_renewal_reminder", 2, "enqueued"],
        ["pledge_expired", -PLEDGE_LAPSE_NOTICE_MARGIN_DAYS, "enqueued"],
      ],
    );

    const rows = await commsOf(pledgeId);
    const expiryMs = ms(AFFIRMED_ROW.expires_at);
    assert.deepEqual(
      rows.map((row) => ms(row.next_attempt_at)),
      [expiryMs - 14 * DAY_MS, expiryMs - 7 * DAY_MS, expiryMs - 2 * DAY_MS, expiryMs + PLEDGE_LAPSE_NOTICE_MARGIN_DAYS * DAY_MS],
    );
    // The lapse notice is dated AFTER the deadline, never on it: at exactly `expires_at` it races an
    // episode confirmed in the window's last seconds and the expiry sweeper.
    assert.ok(ms(rows[3].next_attempt_at) > expiryMs);
    // Every row is pending, which is what makes it dormant rather than skipped.
    for (const row of rows) assert.equal(row.status, "pending");
  });

  test("writes four distinct idempotency keys, so none of them collides", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    const c = consentIds[0];
    await schedulePledgeWindowCommunications(t.db, scheduleInput(pledgeId, c));

    assert.deepEqual(
      (await commsOf(pledgeId)).map((row) => row.idempotency_key),
      [`pledge_renewal_reminder:${c}:t14`, `pledge_renewal_reminder:${c}:t7`, `pledge_renewal_reminder:${c}:t2`, `pledge_expired:${c}`],
    );
  });

  // A renewal cancels generation one's dormant rows and schedules a fresh set against the new
  // window. Every key in generation two must be NEW: a collision reads as `deduped`, which counts as
  // success, so the failure would be a backer told nothing when the renewed pledge lapses.
  test("gives a renewal's second generation four rows that collide with none of the first", async () => {
    const { pledgeId, consentIds } = await seedPledge(2);
    const expiryMs = ms(AFFIRMED_ROW.expires_at);
    await schedulePledgeWindowCommunications(t.db, scheduleInput(pledgeId, consentIds[0]));
    const second = await schedulePledgeWindowCommunications(
      t.db,
      scheduleInput(pledgeId, consentIds[1], {
        row: { ...AFFIRMED_ROW, expires_at: new Date(expiryMs + 90 * DAY_MS).toISOString() },
        affirmedAt: new Date(expiryMs - 10 * DAY_MS).toISOString(),
      }),
    );

    assert.deepEqual(second.map((s) => s.outcome), ["enqueued", "enqueued", "enqueued", "enqueued"]);
    const keys = (await commsOf(pledgeId)).map((row) => String(row.idempotency_key));
    assert.equal(keys.length, 8);
    assert.equal(new Set(keys).size, 8);
    assert.deepEqual(keys.filter((k) => k.startsWith("pledge_expired:")).sort(), [`pledge_expired:${consentIds[0]}`, `pledge_expired:${consentIds[1]}`].sort());
  });

  // Reactivation is the harder case: generation one's lapse notice has already SENT and is terminal,
  // so a pledge-keyed replacement would collide with a row that cannot be cancelled.
  test("gives a reactivation a live lapse notice even though the first one already sent", async () => {
    const { pledgeId, consentIds } = await seedPledge(2);
    const expiryMs = ms(AFFIRMED_ROW.expires_at);
    await schedulePledgeWindowCommunications(t.db, scheduleInput(pledgeId, consentIds[0]));
    await t.pg.query("update podcast_pledge_communications set status = 'accepted', accepted_at = now() where pledge_id = $1 and kind = 'pledge_expired'", [pledgeId]);

    const second = await schedulePledgeWindowCommunications(
      t.db,
      scheduleInput(pledgeId, consentIds[1], {
        row: { ...AFFIRMED_ROW, expires_at: new Date(expiryMs + 95 * DAY_MS).toISOString() },
        affirmedAt: new Date(expiryMs + 5 * DAY_MS).toISOString(),
      }),
    );

    assert.equal(second.find((s) => s.kind === "pledge_expired")?.outcome, "enqueued");
    const lapse = (await commsOf(pledgeId)).filter((row) => row.kind === "pledge_expired");
    assert.deepEqual(lapse.map((row) => [row.idempotency_key, row.status]), [
      [`pledge_expired:${consentIds[0]}`, "accepted"],
      [`pledge_expired:${consentIds[1]}`, "pending"],
    ]);
  });

  // THE SKIP RULE: a row dated in the past would be due immediately, so a fan affirming with ten days
  // left would get "your window is closing" in the same minute as the receipt.
  test("skips a reminder whose moment has already passed rather than dating a row in the past", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    const affirmedMs = ms(AFFIRMED_ROW.expires_at) - 10 * DAY_MS;
    const scheduled = await schedulePledgeWindowCommunications(t.db, scheduleInput(pledgeId, consentIds[0], { affirmedAt: new Date(affirmedMs).toISOString() }));

    assert.deepEqual(
      scheduled.map((s) => [s.offsetDays, s.outcome]),
      [
        [14, "skipped_past_due"],
        [7, "enqueued"],
        [2, "enqueued"],
        [-PLEDGE_LAPSE_NOTICE_MARGIN_DAYS, "enqueued"],
      ],
    );
    const rows = await commsOf(pledgeId);
    assert.equal(rows.length, 3);
    for (const row of rows) assert.ok(ms(row.next_attempt_at) > affirmedMs);
  });

  test("reports the skip rather than silently dropping it", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    const scheduled = await schedulePledgeWindowCommunications(
      t.db,
      scheduleInput(pledgeId, consentIds[0], { affirmedAt: new Date(ms(AFFIRMED_ROW.expires_at) - DAY_MS).toISOString() }),
    );

    assert.deepEqual(scheduled.filter((s) => s.outcome === "skipped_past_due").map((s) => s.offsetDays), [14, 7, 2]);
    assert.equal(scheduled.find((s) => s.kind === "pledge_expired")?.outcome, "enqueued");
    // A skipped row has no due date, rather than a date nobody will honour.
    for (const s of scheduled) assert.equal(s.dueAt === null, s.outcome === "skipped_past_due");
  });

  // FOUR SEPARATE PROMISES: the lapse notice tells a fan nothing was charged, so a failure on the
  // first reminder must not cost it. The fault is a trigger on this pledge's T-14 row only.
  test("enqueues each row independently, so one failure does not cost the others", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    await t.pg.exec(`
      create or replace function fail_t14() returns trigger language plpgsql as $$
      begin
        if new.pledge_id = '${pledgeId}' and new.idempotency_key like '%:t14' then raise exception 'injected failure'; end if;
        return new;
      end $$;
      create trigger fail_t14 before insert on podcast_pledge_communications for each row execute function fail_t14();
    `);
    const errorSpy = mock.method(console, "error", () => {});
    try {
      const scheduled = await schedulePledgeWindowCommunications(t.db, scheduleInput(pledgeId, consentIds[0]));
      assert.deepEqual(scheduled.map((s) => s.outcome), ["failed", "enqueued", "enqueued", "enqueued"]);
      assert.equal((await commsOf(pledgeId)).length, 3);
      const [message, detail] = errorSpy.mock.calls[0].arguments as [string, Record<string, unknown>];
      assert.equal(message, "Pledge communication was not recorded:");
      assert.equal(detail.pledgeId, pledgeId);
      assert.equal(detail.kind, "pledge_renewal_reminder");
    } finally {
      errorSpy.mock.restore();
      await t.pg.exec("drop trigger fail_t14 on podcast_pledge_communications; drop function fail_t14();");
    }
  });

  // The stored snapshot is what a dispute reads, so the pledge-intrinsic constraint must hold on
  // what was WRITTEN, not only on what was validated.
  test("stores no aggregate in the render snapshot of any scheduled row", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    await schedulePledgeWindowCommunications(t.db, scheduleInput(pledgeId, consentIds[0]));

    const rows = await commsOf(pledgeId);
    assert.equal(rows.length, 4);
    for (const row of rows) {
      const snapshot = row.render_snapshot as { context: Record<string, unknown> };
      assert.doesNotThrow(() => assertReminderContextIsPledgeIntrinsic(snapshot.context));
      assert.doesNotMatch(JSON.stringify(snapshot), /pot|backer|supporters|total_pledg/i);
    }
  });

  test("refuses to schedule a pledge with no expiry rather than guessing one", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    await assert.rejects(schedulePledgeWindowCommunications(t.db, scheduleInput(pledgeId, consentIds[0], { row: { ...AFFIRMED_ROW, expires_at: null } })), /expiry/i);
    assert.equal((await commsOf(pledgeId)).length, 0);
  });
});

describe("cancelling dormant reminders", () => {
  test("cancels the pledge's pending reminders with the reason and counts them", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    await schedulePledgeWindowCommunications(t.db, scheduleInput(pledgeId, consentIds[0]));

    assert.equal(await cancelPendingPledgeReminders(t.db, pledgeId, "renewed"), 3);
    const rows = await commsOf(pledgeId);
    assert.deepEqual(
      rows.map((row) => [row.kind, row.status, row.suppression_reason]),
      [
        ["pledge_renewal_reminder", "canceled", "renewed"],
        ["pledge_renewal_reminder", "canceled", "renewed"],
        ["pledge_renewal_reminder", "canceled", "renewed"],
        // Dated after the deadline of a pledge still live, so it is the lapse notice that must still send.
        ["pledge_expired", "pending", null],
      ],
    );
  });

  // NEVER THROWS: every caller has already performed the operative act. Null tells "we do not
  // know" apart from a real zero.
  test("returns null instead of throwing when the write fails", async () => {
    const error = new Error("nope");
    const errorSpy = mock.method(console, "error", () => {});
    try {
      assert.equal(await cancelPendingPledgeReminders(failingAt("update", error), "pledge-1", "revoked"), null);
      assert.deepEqual(errorSpy.mock.calls[0].arguments, ["Cancelling dormant pledge reminders threw:", { pledgeId: "pledge-1", reason: "revoked", error }]);
    } finally {
      errorSpy.mock.restore();
    }
  });

  test("reports a real zero as zero, not as unknown", async () => {
    const { pledgeId } = await seedPledge();
    assert.equal(await cancelPendingPledgeReminders(t.db, pledgeId, "lapsed"), 0);
  });
});

describe("restoring dormant reminders (I8)", () => {
  test("puts back only the current consent's canceled window rows that are still ahead", async () => {
    const { pledgeId, consentIds } = await seedPledge(2);
    const [old, current] = consentIds;
    await t.pg.query("update podcast_pledges set current_consent_id = $1 where id = $2", [current, pledgeId]);
    const row = { pledge_id: pledgeId, kind: "pledge_renewal_reminder", recipient_email: "a@x.test", template_key: "k", template_version: "1", subject: "s", body_html: "h", body_text: "t", render_snapshot: {}, content_hash: "x", status: "canceled", suppression_reason: "confirmed" };
    const ahead = await t.insert("podcast_pledge_communications", { ...row, consent_id: current, idempotency_key: `a-${randomUUID()}`, next_attempt_at: daysFromNow(5) });
    const behind = await t.insert("podcast_pledge_communications", { ...row, consent_id: current, idempotency_key: `b-${randomUUID()}`, next_attempt_at: daysFromNow(-1) });
    const superseded = await t.insert("podcast_pledge_communications", { ...row, consent_id: old, idempotency_key: `c-${randomUUID()}`, next_attempt_at: daysFromNow(5) });
    const receipt = await t.insert("podcast_pledge_communications", { ...row, kind: "pledge_affirmed", consent_id: current, idempotency_key: `d-${randomUUID()}`, next_attempt_at: daysFromNow(5) });

    assert.equal(await restorePendingPledgeReminders(t.db, pledgeId), 1);
    const status = new Map((await commsOf(pledgeId)).map((r) => [r.id, r.status]));
    assert.equal(status.get(ahead), "pending");
    assert.equal(status.get(behind), "canceled");
    assert.equal(status.get(superseded), "canceled");
    assert.equal(status.get(receipt), "canceled");
  });

  test("restores nothing for a pledge with no current consent", async () => {
    const { pledgeId } = await seedPledge();
    assert.equal(await restorePendingPledgeReminders(t.db, pledgeId), 0);
  });
});

describe("the enqueue gate (fail-closed)", () => {
  after(() => setConfig("pledge_communications_enabled", "true"));

  test("writes NOTHING when pledge_communications_enabled is off", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    await setConfig("pledge_communications_enabled", "false");
    try {
      assert.deepEqual(await enqueuePledgeCommunication(t.db, affirmedInput(pledgeId, consentIds[0])), { status: "disabled", communicationId: null, deduped: false });
      assert.equal((await commsOf(pledgeId)).length, 0);
    } finally {
      await setConfig("pledge_communications_enabled", "true");
    }
  });

  // The gate read fails closed on an unreadable table, so an anomaly cannot arm receipts.
  test("treats an unreadable gate as off", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    const result = await enqueuePledgeCommunication(failingAt("select"), affirmedInput(pledgeId, consentIds[0]));
    assert.equal(result.status, "disabled");
    assert.equal((await commsOf(pledgeId)).length, 0);
  });
});

describe("the row the enqueue writes", () => {
  test("stores the rendered content, the version and the hash (D10)", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    const input = affirmedInput(pledgeId, consentIds[0]);
    const result = await enqueuePledgeCommunication(t.db, input);

    const [row] = await commsOf(pledgeId);
    assert.deepEqual(result, { status: "enqueued", communicationId: row.id, deduped: false });
    const rendered = renderPledgeCommunication(input.render);
    assert.equal(row.kind, "pledge_affirmed");
    assert.equal(row.consent_id, consentIds[0]);
    assert.equal(row.idempotency_key, `pledge_affirmed:${consentIds[0]}`);
    assert.equal(row.template_key, rendered.templateKey);
    assert.equal(row.template_version, rendered.templateVersion);
    assert.equal(row.subject, rendered.subject);
    assert.equal(row.body_html, rendered.html);
    assert.equal(row.body_text, rendered.text);
    assert.equal(row.status, "pending");
    assert.equal(row.suppression_reason, null);
    assert.match(String(row.content_hash), /^[0-9a-f]{64}$/);
    // Due now: an event-triggered receipt takes the column's default.
    assert.ok(Math.abs(ms(row.next_attempt_at) - Date.now()) < 60_000);
  });

  // D12: the address is snapshotted, never re-resolved through the FK at send time; the address at
  // the time is the fact, and a completed pledge outlives its profile row.
  test("snapshots the recipient rather than only pointing at the profile", async () => {
    const { pledgeId, consentIds, backerId } = await seedPledge();
    await enqueuePledgeCommunication(t.db, affirmedInput(pledgeId, consentIds[0], { ...RECIPIENT, profileId: backerId }));

    const [row] = await commsOf(pledgeId);
    assert.equal(row.recipient_email, "ada@example.com");
    assert.equal(row.recipient_name, "Ada Lovelace");
    assert.equal(row.recipient_profile_id, backerId);
  });

  test("stores the render snapshot so a stored sentence can be situated later", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    await enqueuePledgeCommunication(t.db, affirmedInput(pledgeId, consentIds[0]));

    const snapshot = (await commsOf(pledgeId))[0].render_snapshot as Record<string, unknown>;
    assert.equal(snapshot.kind, "pledge_affirmed");
    assert.equal(snapshot.template_key, "pledge-affirmed");
    assert.equal((snapshot.context as Record<string, unknown>).beneficiaryName, "Girls Who Code");
  });
});

describe("a backer with no usable address", () => {
  // A RECORDED, READABLE, suppressed row rather than no receipt at all. Terminal on purpose: left
  // pending, the drainer would claim it every minute forever for an address that does not exist.
  test("records a suppressed row with its reason instead of skipping", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    const result = await enqueuePledgeCommunication(t.db, affirmedInput(pledgeId, consentIds[0], { email: null, name: null, profileId: null }));

    const [row] = await commsOf(pledgeId);
    assert.deepEqual(result, { status: "suppressed", communicationId: row.id, deduped: false, suppressionReason: SUPPRESSION_NO_EMAIL });
    assert.equal(row.status, "suppressed");
    assert.equal(row.recipient_email, null);
    assert.equal(row.suppression_reason, SUPPRESSION_NO_EMAIL);
    // The body is still stored: support can read what the receipt said.
    assert.match(String(row.body_text), /Girls Who Code/);
  });

  test("treats a whitespace-only address as no address", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    await enqueuePledgeCommunication(t.db, affirmedInput(pledgeId, consentIds[0], { email: "   ", name: null, profileId: null }));

    const [row] = await commsOf(pledgeId);
    assert.equal(row.recipient_email, null);
    assert.equal(row.status, "suppressed");
  });
});

describe("idempotency", () => {
  test("returns the FIRST receipt on a key collision, because that is the one the fan was sent", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    const first = await enqueuePledgeCommunication(t.db, affirmedInput(pledgeId, consentIds[0]));
    await t.pg.query("update podcast_pledge_communications set status = 'accepted', accepted_at = now() where id = $1", [first.communicationId]);

    const replay = await enqueuePledgeCommunication(t.db, affirmedInput(pledgeId, consentIds[0]));

    assert.deepEqual(replay, { status: "deduped", communicationId: first.communicationId, deduped: true });
    const rows = await commsOf(pledgeId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "accepted");
  });
});

describe("a real write failure", () => {
  // Anything other than a key collision is a failure and must THROW: reporting it as a dedupe would
  // claim a receipt exists when none does, the exact gap D10 closes. The driver's SQLSTATE stays on
  // the error's cause, so the server log keeps it.
  test("throws rather than reporting a dedupe, carrying the driver detail", async () => {
    const { pledgeId } = await seedPledge();
    const other = await seedPledge();
    const error = await enqueuePledgeCommunication(t.db, affirmedInput(pledgeId, other.consentIds[0])).then(
      () => null,
      (e: unknown) => e,
    );
    assert.ok(error instanceof Error);
    assert.match(error.message, /could not record the pledge communication/i);
    assert.equal(pgErrorCode(error), "23503");
    assert.equal((await commsOf(pledgeId)).length, 0);
  });
});

// THE NEVER-BLOCKS SEAM at its own layer: the one every caller past its operative act gets, and the
// only one that reports a precise status rather than "something failed".
describe("recordPledgeCommunicationSafely", () => {
  test("returns `failed` instead of throwing when the write fails", async () => {
    const { pledgeId } = await seedPledge();
    const other = await seedPledge();
    const errorSpy = mock.method(console, "error", () => {});
    try {
      assert.equal(await recordPledgeCommunicationSafely(t.db, affirmedInput(pledgeId, other.consentIds[0])), "failed");
      const [message, detail] = errorSpy.mock.calls[0].arguments as [string, Record<string, unknown>];
      assert.equal(message, "Pledge communication was not recorded:");
      assert.equal(detail.kind, "pledge_affirmed");
      assert.ok(detail.error instanceof Error);
    } finally {
      errorSpy.mock.restore();
    }
  });

  test("returns `failed` instead of throwing when the database handle itself throws", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    const errorSpy = mock.method(console, "error", () => {});
    try {
      assert.equal(await recordPledgeCommunicationSafely(failingAt("insert", new TypeError("not a function")), affirmedInput(pledgeId, consentIds[0])), "failed");
      const detail = errorSpy.mock.calls[0].arguments[1] as Record<string, unknown>;
      // Wrapped as the write failure it is; the original stays on the cause.
      assert.ok(detail.error instanceof Error && detail.error.cause instanceof TypeError);
    } finally {
      errorSpy.mock.restore();
    }
  });

  test("passes the real status through untouched when the write succeeds", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    assert.equal(await recordPledgeCommunicationSafely(t.db, affirmedInput(pledgeId, consentIds[0])), "enqueued");
  });

  test("reports `disabled` rather than `failed` when the switch is off", async () => {
    const { pledgeId, consentIds } = await seedPledge();
    await setConfig("pledge_communications_enabled", "false");
    try {
      assert.equal(await recordPledgeCommunicationSafely(t.db, affirmedInput(pledgeId, consentIds[0])), "disabled");
    } finally {
      await setConfig("pledge_communications_enabled", "true");
    }
  });
});

describe("resolvePledgeRecipient", () => {
  test("reads the address and composed name off the profile", async () => {
    const { backerId } = await seedPledge();
    const [{ email }] = await t.rows<{ email: string }>("select email from profiles where id = $1", [backerId]);
    assert.deepEqual(await resolvePledgeRecipient(t.db, backerId), { email, name: "Ada Lovelace", profileId: backerId });
  });

  // Never throws: a backer whose profile cannot be read still gets a (suppressed) row, because the
  // alternative is an affirmation with no receipt anywhere.
  test("degrades to the fallback address on a read error instead of throwing", async () => {
    const errorSpy = mock.method(console, "error", () => {});
    try {
      assert.deepEqual(await resolvePledgeRecipient(failingAt("select"), "profile-1", "fallback@example.com"), { email: "fallback@example.com", name: null, profileId: "profile-1" });
    } finally {
      errorSpy.mock.restore();
    }
  });

  test("returns a null address rather than a partial name when nothing is on file", async () => {
    const profileId = await t.insert("profiles", { email: null, slug: `blank-${randomUUID().slice(0, 8)}`, first_name: null, last_name: null, profile_type: "reserved" });
    assert.deepEqual(await resolvePledgeRecipient(t.db, profileId), { email: null, name: null, profileId });
  });

  test("handles a pledge with no backer at all", async () => {
    assert.deepEqual(await resolvePledgeRecipient(t.db, null, "guest@example.com"), { email: "guest@example.com", name: null, profileId: null });
  });
});
