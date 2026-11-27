// The consent step on real rows (PGlite): `recordPledgeConsent` (services/pledges/consent.ts) and the
// backer's affirmation service `affirmPledgeConsent` (services/pledges/affirmPledgeConsent.ts) that the
// nominate flow's Server Action calls. `npm run test:pglite`.
//
// THE WHOLE CONSENT BLOCK MOVES OR NONE OF IT DOES (F2-residual). The consent row is INSERTed first
// (append-only), then ONE conditional UPDATE points the pledge at it and stamps all eight consent
// columns. A renewal that loses to a concurrent revocation must not stamp a fresh affirmation onto
// the revoked pledge: the consent snapshot is the document a dispute reads (D12, §5.5). The floor
// (never canceled/refunded/failed, never conditional canceled/refunded) applies to every caller; a
// caller's own guard rides on top. `expired` is absent on purpose: reactivation affirms a lapsed pledge.
// The orphan consent row a loser leaves is inert: nothing charges off a row no pledge points at.
//
// THE SERVER OWNS THE TEXT (v2): it is re-derived from the pledge row and the client's echo is verified
// against it, never believed. Only a draft may be affirmed (I2). Once the affirmation is on file nothing
// may fail the request: the receipt (the outbox row, D10), the window's dormant emails (P4), the in-app
// row and the marketing sync (CAMPAIGN_PLEDGED) each fail alone. Where the pledge came from rides on the
// `consent_affirmed` event's payload, never on the money row, and a malformed record is dropped.
//
// Side-effect failures and the race against a revocation are provoked with real triggers on the rows.
import { after, before, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPledgeTestDb, daysFromNow, pledgeRow, type PledgeTestDb } from "./_pledgeDb";
import { AppError, isAppError } from "@/lib/errors";
import { hashConsentText, PLEDGE_CONSENT_VERSION } from "@/lib/pledging/server";
import { RESEND_EVENTS } from "@/constants/resend";
import { buildConsentMaterialFromPledgeRow, recordPledgeConsent, type ConsentSourceRow, type RecordConsentInput } from "@/services/pledges/consent";
import { affirmPledgeConsent, sendPledgedSupporterEvent } from "@/services/pledges/affirmPledgeConsent";
import { readPledgeRow } from "@/services/pledges/contract";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
  await config("pledge_saving_enabled", "true");
});

async function config(key: string, value: string | null) {
  await t.pg.query("delete from app_configs where key = $1", [key]);
  if (value !== null) await t.pg.query("insert into app_configs (key, value) values ($1, $2)", [key, value]);
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    assert.ok(isAppError(error), `expected an AppError, got ${String(error)}`);
    return error;
  }
  throw new Error("expected a refusal");
}

/** Runs `work` with a trigger on `table` whose body runs for rows matching `when`; dropped afterwards. */
async function withTrigger<T>(table: string, timing: "before insert" | "after insert" | "before update", when: string, body: string, work: () => Promise<T>): Promise<T> {
  const name = `test_trigger_${randomUUID().replace(/-/g, "")}`;
  await t.pg.exec(`create function ${name}() returns trigger language plpgsql as $fn$ begin ${body}; return new; end $fn$;`);
  await t.pg.exec(`create trigger ${name} ${timing} on "${table}" for each row when (${when}) execute function ${name}();`);
  try {
    return await work();
  } finally {
    await t.pg.exec(`drop trigger ${name} on "${table}"; drop function ${name}();`);
  }
}

const CONSENT_COLUMNS = [
  "consent_confirmed_at",
  "current_consent_id",
  "consent_text_version",
  "consent_text_hash",
  "consent_text_snapshot",
  "consent_render_snapshot",
  "consent_ip",
  "consent_user_agent",
] as const;

const consentBlock = async (pledgeId: string) =>
  (await t.rows<Record<string, unknown>>(`select ${CONSENT_COLUMNS.join(", ")} from podcast_pledges where id = $1`, [pledgeId]))[0];
const consents = (pledgeId: string) =>
  t.rows<{ id: string; consent_text: string; consent_ip: string | null; consent_user_agent: string | null; confirmed_at: Date; consent_render_snapshot: Record<string, unknown> }>(
    "select id, consent_text, consent_ip, consent_user_agent, confirmed_at, consent_render_snapshot from podcast_pledge_consents where pledge_id = $1",
    [pledgeId],
  );
const events = (pledgeId: string) =>
  t.rows<{ event_type: string; payload: Record<string, unknown> }>("select event_type, payload from podcast_pledge_events where pledge_id = $1", [pledgeId]);
const communications = (pledgeId: string) =>
  t.rows<Record<string, unknown>>(
    "select kind, consent_id, status, idempotency_key, content_hash, body_text, next_attempt_at from podcast_pledge_communications where pledge_id = $1",
    [pledgeId],
  );
const notificationsFor = (pledgeId: string) =>
  t.rows<{ type: string; to: string; message: string | null; metadata: Record<string, unknown> }>(
    "select type, \"to\", message, metadata from notifications where metadata->>'pledge_id' = $1",
    [pledgeId],
  );

describe("recordPledgeConsent: the conditional consent block", () => {
  const INPUT: RecordConsentInput = {
    ipAddress: "203.0.113.10",
    userAgent: "node-test",
    consentText: "I authorize this pledge.",
    renderSnapshot: { consent_text: "I authorize this pledge.", expires_at: "2026-11-04T00:00:00.000Z" },
  };

  async function pledge(over: Record<string, unknown> = {}): Promise<string> {
    const tag = randomUUID().slice(0, 8);
    const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: `show-${tag}` });
    return t.insert("podcast_pledges", pledgeRow(podcastId, over));
  }

  async function assertUntouched(pledgeId: string) {
    const block = await consentBlock(pledgeId);
    for (const column of CONSENT_COLUMNS) assert.equal(block[column], null, `${column} moved on a loss`);
  }

  test("writes all eight consent columns and the consent_affirmed event when it wins", async () => {
    const pledgeId = await pledge();

    const { consentId, confirmedAt } = await recordPledgeConsent(t.db, pledgeId, INPUT);

    const block = await consentBlock(pledgeId);
    assert.equal(block.current_consent_id, consentId);
    assert.equal((block.consent_confirmed_at as Date).toISOString(), confirmedAt);
    assert.equal(block.consent_text_version, PLEDGE_CONSENT_VERSION);
    assert.equal(block.consent_text_hash, hashConsentText(INPUT.consentText));
    assert.equal(block.consent_text_snapshot, INPUT.consentText);
    assert.deepEqual(block.consent_render_snapshot, INPUT.renderSnapshot);
    assert.equal(block.consent_ip, "203.0.113.10");
    assert.equal(block.consent_user_agent, "node-test");
    const [row] = await consents(pledgeId);
    assert.equal(row.id, consentId);
    assert.equal(row.consent_text, INPUT.consentText);
    const [event] = await events(pledgeId);
    assert.equal(event.event_type, "consent_affirmed");
    assert.equal(event.payload.consent_id, consentId);
  });

  /**
   * THE LOSER'S PLEDGE ROW IS UNCHANGED ON THE WHOLE CONSENT BLOCK, not just the pointer: the failure
   * this closes was eight columns wide. The guard is in the UPDATE's WHERE, so the database decides.
   */
  test("refuses consent_race_lost and leaves every consent column untouched on a settled pledge", async () => {
    const pledgeId = await pledge({ status: "canceled", conditional_status: "canceled" });

    const error = await rejection(recordPledgeConsent(t.db, pledgeId, INPUT));

    assert.equal(error.code, "consent_race_lost");
    await assertUntouched(pledgeId);
    // No event claiming an affirmation that did not land.
    assert.equal((await events(pledgeId)).length, 0);
  });

  test("leaves the append-only consent row behind on a loss, named in the refusal", async () => {
    const pledgeId = await pledge({ status: "refunded", conditional_status: "refunded" });

    const error = await rejection(recordPledgeConsent(t.db, pledgeId, INPUT));

    const rows = await consents(pledgeId);
    assert.equal(rows.length, 1);
    assert.equal(error.details?.consentId, rows[0].id);
  });

  /** The floor applies to every caller, including the FIRST affirmation, which supplies no guard. */
  for (const [status, conditional] of [
    ["canceled", "canceled"],
    ["refunded", "refunded"],
    ["failed", "failed"],
    ["confirmed", "canceled"],
    ["confirmed", "refunded"],
  ] as const) {
    test(`never stamps consent onto a ${status}/${conditional} pledge`, async () => {
      const pledgeId = await pledge({ status, conditional_status: conditional });
      assert.equal((await rejection(recordPledgeConsent(t.db, pledgeId, INPUT))).code, "consent_race_lost");
      await assertUntouched(pledgeId);
    });
  }

  test("does not forbid `expired`, which reactivation needs", async () => {
    const pledgeId = await pledge({ status: "expired", conditional_status: "expired" });
    const { consentId } = await recordPledgeConsent(t.db, pledgeId, INPUT);
    assert.equal((await consentBlock(pledgeId)).current_consent_id, consentId);
  });

  describe("a caller's own guard rides on top of the floor", () => {
    const guard = { eq: { status: "confirmed", renewal_count: 0 }, notNull: ["reaffirmation_required_at"] };

    test("stamps a pledge that matches every clause", async () => {
      const pledgeId = await pledge({ reaffirmation_required_at: daysFromNow(-1) });
      const { consentId } = await recordPledgeConsent(t.db, pledgeId, { ...INPUT, guard });
      assert.equal((await consentBlock(pledgeId)).current_consent_id, consentId);
    });

    test("refuses a pledge whose equality clause moved (renewal already spent)", async () => {
      const pledgeId = await pledge({ renewal_count: 1, reaffirmation_required_at: daysFromNow(-1) });
      assert.equal((await rejection(recordPledgeConsent(t.db, pledgeId, { ...INPUT, guard }))).code, "consent_race_lost");
      await assertUntouched(pledgeId);
    });

    test("refuses a pledge whose not-null clause no longer holds", async () => {
      const pledgeId = await pledge();
      assert.equal((await rejection(recordPledgeConsent(t.db, pledgeId, { ...INPUT, guard }))).code, "consent_race_lost");
      await assertUntouched(pledgeId);
    });
  });

  /**
   * THE HALF-STATE: the consent row exists and is immutable, the pledge just does not point at it.
   * Its own code, because a generic failure reads as "nothing happened"; confirming again is safe.
   */
  test("a pointer write that fails refuses consent_pointer_not_updated, naming the consent on file", async () => {
    const pledgeId = await pledge();
    const error = await withTrigger("podcast_pledges", "before update", `old.id = '${pledgeId}'`, "raise exception 'pointer write failed'", () =>
      rejection(recordPledgeConsent(t.db, pledgeId, INPUT)),
    );
    assert.equal(error.code, "consent_pointer_not_updated");
    const rows = await consents(pledgeId);
    assert.equal(rows.length, 1);
    assert.equal(error.details?.consentId, rows[0].id);
    await assertUntouched(pledgeId);
  });

  describe("attribution", () => {
    const ATTRIBUTION = {
      ref: "AB12CD",
      utm_source: "newsletter",
      utm_medium: "email",
      utm_campaign: "oct-call",
      landing_path: "/podcasts/jre/guests/saylor",
      captured_at: "2026-10-07T10:00:00.000Z",
    };

    test("records where the pledge came from on its consent_affirmed event, never on the pledge row", async () => {
      const pledgeId = await pledge();
      const { consentId } = await recordPledgeConsent(t.db, pledgeId, { ...INPUT, attribution: ATTRIBUTION });
      const [event] = await events(pledgeId);
      assert.equal(event.payload.consent_id, consentId);
      assert.deepEqual(event.payload.attribution, ATTRIBUTION);
    });

    test("leaves the event payload without attribution when there is nothing to record", async () => {
      const pledgeId = await pledge();
      await recordPledgeConsent(t.db, pledgeId, INPUT);
      const [event] = await events(pledgeId);
      assert.equal("attribution" in event.payload, false);
    });
  });
});

describe("affirmPledgeConsent", () => {
  /** Every ops-runner request the marketing tier makes; nothing reaches a network. */
  const opsRequests: Array<{ url: string; init: RequestInit }> = [];
  const realFetch = globalThis.fetch;

  before(() => {
    process.env.OPS_RUNNER_URL = "http://ops-runner.test";
    process.env.WORKER_API_KEY = "test";
    globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.startsWith("http://ops-runner.test/")) throw new Error(`unexpected fetch to ${url}`);
      opsRequests.push({ url, init });
      return new Response(JSON.stringify({ success: true, error: null, data: { jobId: "job-1", deduped: false } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;
  });

  after(() => {
    globalThis.fetch = realFetch;
    delete process.env.OPS_RUNNER_URL;
    delete process.env.WORKER_API_KEY;
  });

  /** The supporter events submitted for one pledge, after the background work has had a chance to run. */
  async function supporterEvents(pledgeId: string, expected: number) {
    const mine = () => opsRequests.filter((r) => JSON.parse(String(r.init.body)).sourceId === `pledge:${pledgeId}`);
    for (let i = 0; i < 200 && mine().length < expected; i++) await new Promise((r) => setTimeout(r, 5));
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
    return mine();
  }

  /** A show, its nominee, the backer (with a Supabase user) and their pending v2 draft. */
  async function draft(over: Record<string, unknown> = {}, backerOver: Record<string, unknown> = {}) {
    const tag = randomUUID().slice(0, 8);
    const podcastSlug = `show-${tag}`;
    const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: podcastSlug });
    const nomineeSlug = `ada-${tag}`;
    const nomineeId = await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: nomineeSlug, first_name: "Ada", last_name: "Lovelace", profile_type: "reserved" });
    const authId = randomUUID();
    await t.pg.query("insert into auth.users (id, email) values ($1, $2)", [authId, `${authId}@x.test`]);
    const backerId = await t.insert("profiles", {
      email: `Grace.${tag}@Example.com`,
      slug: `fan-${tag}`,
      first_name: "Grace",
      last_name: "Hopper",
      profile_type: "user",
      supabase_user_id: authId,
      ...backerOver,
    });
    const pledgeId = await t.insert(
      "podcast_pledges",
      pledgeRow(podcastId, {
        status: "pending",
        conditional_status: "none",
        backer_id: backerId,
        nominee_profile_id: nomineeId,
        total_amount_cents: 2500,
        fee_cents: 125,
        earmark_cents: 2375,
        send_later_amount_cents: 2500,
        recipient_organization_name_snapshot: "Girls Who Code",
        podcast_name_snapshot: `Show ${tag}`,
        podcast_slug_snapshot: podcastSlug,
        guest_name_snapshot: "Ada Lovelace",
        customer_email: `pay-${tag}@example.com`,
        expires_at: daysFromNow(90),
        consent_render_snapshot: { beneficiary_assignment_id: randomUUID() },
        ...over,
      }),
    );
    return { pledgeId, backerId, authId, podcastId, podcastSlug, nomineeSlug, tag };
  }

  type Draft = Awaited<ReturnType<typeof draft>>;

  /** The consent as the action runs it: the service, then (off the reply) the marketing sync it answered. */
  const affirm = async (d: Draft, body: unknown, backer: string | null = d.backerId) => {
    const { pledgedEvent, ...affirmed } = await affirmPledgeConsent(t.db, { pledgeId: d.pledgeId, backer: async () => backer, body, ipAddress: "203.0.113.10", userAgent: "node-test" });
    sendPledgedSupporterEvent(t.db, pledgedEvent).catch(() => undefined);
    return affirmed;
  };

  const serverText = async (pledgeId: string) => {
    const row = await readPledgeRow(t.db, { pledgeId });
    assert.ok(row);
    return buildConsentMaterialFromPledgeRow(row as ConsentSourceRow).consentText;
  };

  /** A refusal writes nothing: no consent row, no stamped block, no event. */
  async function assertNothingRecorded(pledgeId: string) {
    assert.equal((await consents(pledgeId)).length, 0);
    assert.equal((await consentBlock(pledgeId)).current_consent_id, null);
    assert.equal((await events(pledgeId)).length, 0);
  }

  describe("the gates", () => {
    // Recording an affirmation is part of saving, so it stops when saving does.
    test("refuses pledge_saving_disabled when the SAVING switch is off, and records nothing", async () => {
      const d = await draft();
      await config("pledge_saving_enabled", null);
      try {
        assert.equal((await rejection(affirm(d, {}))).code, "pledge_saving_disabled");
      } finally {
        await config("pledge_saving_enabled", "true");
      }
      await assertNothingRecorded(d.pledgeId);
    });

    test("does NOT require the charging switch (consent is a saving concern)", async () => {
      const d = await draft();
      await config("pledge_charging_enabled", "false");
      try {
        assert.equal((await affirm(d, {})).recorded, true);
      } finally {
        await config("pledge_charging_enabled", null);
      }
    });

    test("refuses sign_in when the token proves nobody", async () => {
      const d = await draft();
      assert.equal((await rejection(affirm(d, {}, null))).code, "sign_in");
      await assertNothingRecorded(d.pledgeId);
    });

    test("refuses invalid_input for a body that is not the wire shape", async () => {
      const d = await draft();
      assert.equal((await rejection(affirm(d, { consentText: "" }))).code, "invalid_input");
      assert.equal((await rejection(affirm(d, "yes"))).code, "invalid_input");
      await assertNothingRecorded(d.pledgeId);
    });

    // An id in a URL is not an authorization: the read is scoped to the signed-in backer.
    test("answers pledge_not_found for a pledge that is not the caller's, and records nothing", async () => {
      const d = await draft();
      const other = await draft();
      assert.equal((await rejection(affirm(d, {}, other.backerId))).code, "pledge_not_found");
      await assertNothingRecorded(d.pledgeId);
    });
  });

  /**
   * THE V2 CONTRACT. Under v1 the client posted the amounts, fee, recipient, split and sentence and
   * the route compared them field by field, so the hashed artifact was only as trustworthy as that list.
   */
  describe("the server owns the text", () => {
    test("records the text it derived from the pledge row, with the request's address and agent", async () => {
      const d = await draft();
      const text = await serverText(d.pledgeId);

      const result = await affirm(d, { consentText: text });

      assert.equal(result.recorded, true);
      const [row] = await consents(d.pledgeId);
      assert.equal(row.consent_text, text);
      assert.equal(row.consent_ip, "203.0.113.10");
      assert.equal(row.consent_user_agent, "node-test");
      assert.equal(row.consent_render_snapshot.consent_text, text);
      assert.equal((await consentBlock(d.pledgeId)).current_consent_id, row.id);
    });

    test("works with no echoed text at all, and still records the server's own", async () => {
      const d = await draft();
      await affirm(d, {});
      const [row] = await consents(d.pledgeId);
      assert.equal(row.consent_text, await serverText(d.pledgeId));
    });

    test("refuses consent_payload_mismatch for an echo that does not match, and records nothing", async () => {
      const d = await draft();
      assert.equal((await rejection(affirm(d, { consentText: "You pledge $25.00 and we keep all of it." }))).code, "consent_payload_mismatch");
      await assertNothingRecorded(d.pledgeId);
    });

    /** A v1 payload's sentence cannot match the v2 text: filing it would affirm terms nobody offers. */
    test("refuses a v1 client's payload rather than filing it", async () => {
      const d = await draft();
      const error = await rejection(
        affirm(d, {
          consentText: "By confirming, you authorize dLogos to charge $20 later if this episode is verified as released before Oct 4, 2026.",
          sendNowAmountCents: 500,
          sendLaterAmountCents: 2000,
          feeCents: 125,
          recipientOrganizationName: "Girls Who Code",
          expiresAt: "2026-10-04T00:00:00.000Z",
          splitNowPercent: 20,
          splitLaterPercent: 80,
        }),
      );
      assert.equal(error.code, "consent_payload_mismatch");
      await assertNothingRecorded(d.pledgeId);
    });

    // The numbers are no longer an input, so a client cannot move them by sending them.
    test("ignores numeric fields a client sends alongside a matching text", async () => {
      const d = await draft();
      const text = await serverText(d.pledgeId);

      await affirm(d, { consentText: text, feeCents: 1, sendLaterAmountCents: 999_999, recipientOrganizationName: "Some Other Charity" });

      const [row] = await consents(d.pledgeId);
      assert.equal(row.consent_text, text);
      const [money] = await t.rows<Record<string, unknown>>(
        "select fee_cents, send_later_amount_cents, recipient_organization_name_snapshot from podcast_pledges where id = $1",
        [d.pledgeId],
      );
      assert.deepEqual(money, { fee_cents: 125, send_later_amount_cents: 2500, recipient_organization_name_snapshot: "Girls Who Code" });
    });

    /** A draft written before the beneficiary assignment was recorded cannot produce a v2 consent. */
    test("refuses consent_terms_unavailable when the row cannot produce a v2 consent, logging the reason", async () => {
      const d = await draft({ consent_render_snapshot: null });
      const warn = mock.method(console, "warn", () => undefined);
      try {
        const error = await rejection(affirm(d, {}));
        assert.equal(error.code, "consent_terms_unavailable");
        assert.equal(error.details, undefined);
        assert.equal(warn.mock.calls[0].arguments[0], "Cannot build consent text for pledge:");
      } finally {
        warn.mock.restore();
      }
      await assertNothingRecorded(d.pledgeId);
    });
  });

  /**
   * I2. The affirmation is stamped onto the PLEDGE ROW, so without this gate it could be filed against
   * a pledge already confirmed (and possibly charged), overwriting the consent describing what was armed.
   */
  describe("only a draft may be affirmed", () => {
    for (const [status, conditional] of [
      ["failed", "failed"],
      ["expired", "expired"],
      ["canceled", "canceled"],
      ["refunded", "refunded"],
    ] as const) {
      test(`refuses consent_not_open for a ${status} pledge and writes nothing`, async () => {
        const d = await draft({ status, conditional_status: conditional });
        assert.equal((await rejection(affirm(d, {}))).code, "consent_not_open");
        await assertNothingRecorded(d.pledgeId);
      });
    }

    test("refuses consent_already_confirmed for a confirmed pledge", async () => {
      const d = await draft({ status: "confirmed", conditional_status: "active" });
      assert.equal((await rejection(affirm(d, {}))).code, "consent_already_confirmed");
      await assertNothingRecorded(d.pledgeId);
    });

    // The gate is on the ROW's status, so it cannot be talked past from the request body.
    test("cannot be bypassed by a status in the request body", async () => {
      const d = await draft({ status: "canceled", conditional_status: "canceled" });
      assert.equal((await rejection(affirm(d, { status: "pending" }))).code, "consent_not_open");
      await assertNothingRecorded(d.pledgeId);
    });
  });

  /**
   * A LOST RACE IS NOT A FAILURE. The pledge is a draft when read and revoked by the time the pointer is
   * written (a trigger on the consent insert lands the revocation in between): nothing is stamped, and
   * the fan is not told to try again, since retrying cannot succeed on a revoked pledge.
   */
  test("refuses consent_race_lost when the pledge is revoked while the consent is recorded", async () => {
    const d = await draft();
    await config("pledge_communications_enabled", "true");
    try {
      const error = await withTrigger(
        "podcast_pledge_consents",
        "after insert",
        `new.pledge_id = '${d.pledgeId}'`,
        "update podcast_pledges set status = 'canceled', conditional_status = 'canceled' where id = new.pledge_id",
        () => rejection(affirm(d, {})),
      );
      assert.equal(error.code, "consent_race_lost");
      assert.equal(typeof error.details?.consentId, "string");
    } finally {
      await config("pledge_communications_enabled", null);
    }
    assert.equal((await consentBlock(d.pledgeId)).current_consent_id, null);
    assert.equal((await events(d.pledgeId)).length, 0);
    // Nothing after the affirmation ran: no receipt, no in-app row, no marketing sync.
    assert.equal((await communications(d.pledgeId)).length, 0);
    assert.equal((await notificationsFor(d.pledgeId)).length, 0);
    assert.equal((await supporterEvents(d.pledgeId, 0)).length, 0);
  });

  describe("after the affirmation", () => {
    before(() => config("pledge_communications_enabled", "true"));
    after(() => config("pledge_communications_enabled", null));

    const affirmed = (rows: Record<string, unknown>[]) => rows.filter((r) => r.kind === "pledge_affirmed");
    const scheduled = (rows: Record<string, unknown>[]) => rows.filter((r) => r.kind !== "pledge_affirmed");

    /** D10 in one case: the outbox row carries stored rendered content and cites its consent. */
    test("writes the receipt and answers `enqueued`", async () => {
      const d = await draft();

      const result = await affirm(d, {});

      assert.deepEqual(result, { recorded: true, receipt: { status: "enqueued" } });
      const [consent] = await consents(d.pledgeId);
      const rows = affirmed(await communications(d.pledgeId));
      assert.equal(rows.length, 1);
      assert.equal(rows[0].consent_id, consent.id);
      assert.equal(rows[0].status, "pending");
      assert.equal(rows[0].idempotency_key, `pledge_affirmed:${consent.id}`);
      assert.match(String(rows[0].content_hash), /^[0-9a-f]{64}$/);
      assert.match(String(rows[0].body_text), /Girls Who Code/);
    });

    /**
     * STEP 1b: the renewal reminders and the lapse notice, enqueued at the FIRST affirmation with future
     * `next_attempt_at` values: a future-dated pending row sits dormant and then sends itself, no cron.
     */
    test("schedules the reminders and the lapse notice beside the receipt, all dated in the future", async () => {
      const d = await draft();

      await affirm(d, {});

      const rows = await communications(d.pledgeId);
      assert.equal(affirmed(rows).length, 1);
      const kinds = scheduled(rows).map((r) => r.kind);
      assert.equal(kinds.filter((k) => k === "pledge_renewal_reminder").length, 3);
      assert.ok(kinds.includes("pledge_expired"));
      for (const row of scheduled(rows)) assert.ok((row.next_attempt_at as Date).getTime() > Date.now());
    });

    test("writes the PLEDGE_AFFIRMED in-app row to the backer's Supabase user", async () => {
      const d = await draft();

      await affirm(d, {});

      const rows = await notificationsFor(d.pledgeId);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].type, "PLEDGE_AFFIRMED");
      assert.equal(rows[0].to, d.authId);
      assert.equal(rows[0].message, null);
      assert.equal(rows[0].metadata.podcast_slug, d.podcastSlug);
      assert.equal(rows[0].metadata.nominee_name, "Ada Lovelace");
      assert.equal(rows[0].metadata.total_amount_cents, 2500);
    });

    /** Q4: the marketing tier, from the registry, fire-and-forget, dated by the affirmation itself. */
    test("fires CAMPAIGN_PLEDGED to ops-runner in the background", async () => {
      const d = await draft();

      await affirm(d, {});

      const [request] = await supporterEvents(d.pledgeId, 1);
      assert.ok(request);
      assert.equal(request.url, "http://ops-runner.test/resend/supporter-event");
      assert.equal(request.init.method, "POST");
      const body = JSON.parse(String(request.init.body));
      assert.equal(body.eventKey, RESEND_EVENTS.CAMPAIGN_PLEDGED);
      assert.equal(body.sourceId, `pledge:${d.pledgeId}`);
      assert.equal(body.payload.email, `grace.${d.tag}@example.com`);
      assert.equal(body.payload.userId, d.backerId);
      assert.equal(body.payload.displayName, "Grace Hopper");
      const [consent] = await consents(d.pledgeId);
      assert.equal(body.payload.occurredAt, consent.confirmed_at.toISOString());
      assert.deepEqual(body.payload.podcast, { slug: d.podcastSlug, name: `Show ${d.tag}` });
      assert.deepEqual(body.payload.guest, { slug: d.nomineeSlug, name: "Ada Lovelace" });
    });

    test("does not fire CAMPAIGN_PLEDGED when there is no address to sync", async () => {
      const d = await draft({ customer_email: null }, { email: null, x_handle: `@grace${randomUUID().slice(0, 8)}` });

      const result = await affirm(d, {});

      assert.equal(result.recorded, true);
      assert.equal((await supporterEvents(d.pledgeId, 0)).length, 0);
    });

    /**
     * Q3: NEITHER SIDE EFFECT MAY SUPPRESS THE OTHER, in both directions. The missing receipt is
     * reported in the answer (`failed`), never as a failed request: the affirmation stands.
     */
    test("a receipt that cannot be written answers `failed`, and the in-app row is still written", async () => {
      const d = await draft();
      const errorLog = mock.method(console, "error", () => undefined);
      try {
        const result = await withTrigger("podcast_pledge_communications", "before insert", `new.pledge_id = '${d.pledgeId}'`, "raise exception 'outbox down'", () => affirm(d, {}));
        assert.deepEqual(result, { recorded: true, receipt: { status: "failed" } });
        assert.ok(errorLog.mock.calls.some((c) => c.arguments[0] === "Pledge communication was not recorded:"));
      } finally {
        errorLog.mock.restore();
      }
      assert.equal((await consents(d.pledgeId)).length, 1);
      assert.equal((await communications(d.pledgeId)).length, 0);
      assert.equal((await notificationsFor(d.pledgeId)).length, 1);
    });

    test("an in-app row that cannot be written still leaves the receipt recorded", async () => {
      const d = await draft();
      const errorLog = mock.method(console, "error", () => undefined);
      try {
        const result = await withTrigger("notifications", "before insert", `new.metadata->>'pledge_id' = '${d.pledgeId}'`, "raise exception 'notifications down'", () => affirm(d, {}));
        assert.deepEqual(result, { recorded: true, receipt: { status: "enqueued" } });
        assert.ok(errorLog.mock.calls.some((c) => String(c.arguments[0]).includes("PLEDGE_AFFIRMED insert failed")));
      } finally {
        errorLog.mock.restore();
      }
      assert.equal(affirmed(await communications(d.pledgeId)).length, 1);
      assert.equal((await notificationsFor(d.pledgeId)).length, 0);
    });

    /** Guarded alone, like its siblings: a scheduling failure costs the scheduling only. */
    test("window emails that cannot be written cost only themselves: the affirmation and the receipt stand", async () => {
      const d = await draft();
      const errorLog = mock.method(console, "error", () => undefined);
      try {
        const result = await withTrigger(
          "podcast_pledge_communications",
          "before insert",
          `new.pledge_id = '${d.pledgeId}' and new.kind <> 'pledge_affirmed'`,
          "raise exception 'scheduler down'",
          () => affirm(d, {}),
        );
        assert.deepEqual(result, { recorded: true, receipt: { status: "enqueued" } });
      } finally {
        errorLog.mock.restore();
      }
      const rows = await communications(d.pledgeId);
      assert.equal(affirmed(rows).length, 1);
      assert.equal(scheduled(rows).length, 0);
      assert.equal((await notificationsFor(d.pledgeId)).length, 1);
    });

    test("passes a well-formed attribution through to the consent_affirmed event", async () => {
      const d = await draft();
      const attribution = { ref: "AB12CD", utm_source: "newsletter", utm_campaign: "oct-call", landing_path: "/podcasts/jre/guests/saylor", captured_at: "2026-10-07T10:00:00.000Z" };

      await affirm(d, { attribution });

      const [event] = await events(d.pledgeId);
      assert.equal(event.event_type, "consent_affirmed");
      assert.deepEqual(event.payload.attribution, attribution);
    });

    test("still confirms the pledge when the attribution is malformed, and records none", async () => {
      const d = await draft();
      const warn = mock.method(console, "warn", () => undefined);
      try {
        const result = await affirm(d, { attribution: { landing_path: 42, ref: ["not", "a", "string"] } });
        assert.equal(result.recorded, true);
        assert.ok(warn.mock.calls.some((c) => c.arguments[0] === "Pledge consent attribution dropped:"));
      } finally {
        warn.mock.restore();
      }
      const [event] = await events(d.pledgeId);
      assert.equal("attribution" in event.payload, false);
    });
  });

  /** With the communications switch off there is no receipt to miss, so the answer says `disabled`. */
  test("answers `disabled` and writes no outbox row when the communications switch is off", async () => {
    const d = await draft();
    const result = await affirm(d, {});
    assert.deepEqual(result, { recorded: true, receipt: { status: "disabled" } });
    assert.equal((await communications(d.pledgeId)).length, 0);
    // The in-app row is independent of the email switch.
    assert.equal((await notificationsFor(d.pledgeId)).length, 1);
  });
});
