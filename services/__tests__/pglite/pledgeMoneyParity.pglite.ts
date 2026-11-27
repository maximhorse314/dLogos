// The pledge engine's money writes on Drizzle against the SQL functions they replace, on the same
// rows (PGlite). Each scenario is seeded twice with fresh ids: once for the RPC, once for Drizzle;
// the answers and the rows each leaves behind must be equal. `npm run test:pglite`.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPledgeTestDb, daysFromNow, pledgeRow, type PledgeTestDb } from "./_pledgeDb";
import { chargingSwitchOn, claimPledgeForCharge, readMaxAttempts, type ChargeClaimRow } from "@/services/pledges/charge";
import { revokePledgeRow } from "@/services/pledges/revocation";
import { cancelPendingReminderRows, refreshOrganizationTotals, stagePledgesForConfirmedEpisode } from "@/services/pledges/lifecycle";
import { isNominationEpisodeConfirmed, isNominationPledgingClosed } from "@/services/pledges/predicates";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([
    "nomination_episode_confirmed",
    "nomination_pledging_closed",
    "claim_pledge_for_charge",
    "revoke_pledge",
    "stage_pledges_for_confirmed_episode",
    "cancel_pending_pledge_reminders",
    "refresh_verified_organization_totals",
  ]);
});

async function setConfig(key: string, value: string | null) {
  await t.pg.query("delete from app_configs where key = $1", [key]);
  if (value !== null) await t.pg.query("insert into app_configs (key, value) values ($1, $2)", [key, value]);
}

async function charging(on: string | null = "true", settings: string | null = "{\"maxAttempts\": 3}") {
  await setConfig("pledge_charging_enabled", on);
  await setConfig("pledge_charge_settings", settings);
}

/** A show, a nominee, a backer, a cause and its assignment, and (unless told otherwise) the episode confirmed. */
async function nomination({ confirmed = true, nominee = true }: { confirmed?: boolean; nominee?: boolean } = {}) {
  const tag = randomUUID().slice(0, 8);
  const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: `show-${tag}` });
  const nomineeId = nominee ? await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `guest-${tag}`, first_name: "Guest", profile_type: "reserved" }) : null;
  const backerId = await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `fan-${tag}`, first_name: "Fan", profile_type: "user" });
  const orgId = await t.insert("verified_organizations", {
    name: `Cause ${tag}`,
    website_url: "https://example.org",
    display_description: "d",
    ein: `${tag}`,
    is_501c3_verified: true,
  });
  const assignmentId = await t.insert("nomination_beneficiaries", {
    podcast_id: podcastId,
    nominee_profile_id: nomineeId,
    organization_id: orgId,
    organization_name_snapshot: `Cause ${tag}`,
    organization_ein_snapshot: `${tag}`,
  });
  if (confirmed) await t.insert("nomination_episode_confirmations", { podcast_id: podcastId, nominee_profile_id: nomineeId, episode_url: "https://example.org/ep" });
  return { podcastId, nomineeId, backerId, orgId, assignmentId, tag };
}

type Nomination = Awaited<ReturnType<typeof nomination>>;

/** A pledge the claim accepts: card on file, consent current and matching, window open. */
async function claimable(n: Nomination, over: Record<string, unknown> = {}, snapshotOver: Record<string, unknown> = {}) {
  const row = pledgeRow(n.podcastId, {
    nominee_profile_id: n.nomineeId,
    backer_id: n.backerId,
    recipient_organization_id: n.orgId,
    recipient_organization_name_snapshot: `Cause ${n.tag}`,
    recipient_organization_ein_snapshot: n.tag,
    beneficiary_assignment_id: n.assignmentId,
    stripe_customer_id: "cus_test",
    stripe_payment_method_id: "pm_test",
    ...over,
  });
  const pledgeId = await t.insert("podcast_pledges", row);
  const snapshot = {
    total_amount_cents: row.total_amount_cents,
    earmark_cents: row.earmark_cents,
    fee_cents: row.fee_cents,
    send_later_amount_cents: row.send_later_amount_cents,
    beneficiary_assignment_id: n.assignmentId,
    recipient_organization_name: `Cause ${n.tag}`,
    beneficiary_ein: n.tag,
    ...snapshotOver,
  };
  const consentId = await t.insert("podcast_pledge_consents", {
    pledge_id: pledgeId,
    consent_text_version: "2.0",
    consent_text: "terms",
    consent_text_hash: "h",
    consent_render_snapshot: snapshot,
  });
  await t.pg.query("update podcast_pledges set current_consent_id = $1 where id = $2", [consentId, pledgeId]);
  return { pledgeId, consentId };
}

type Seed = { pledgeId: string; consentId: string | null; attemptKey: string; version?: string; consentArg?: string | null };

async function pledgeState(pledgeId: string) {
  const [p] = await t.rows<Record<string, unknown>>(
    "select status, conditional_status, conditional_charge_attempt_count, revocation_requested_at is not null as revocation_requested, cancelled_at is not null as cancelled from podcast_pledges where id = $1",
    [pledgeId],
  );
  const attempts = await t.rows<Record<string, unknown>>(
    "select purpose, status, stripe_intent_id from podcast_pledge_charge_attempts where pledge_id = $1 order by created_at, attempt_key",
    [pledgeId],
  );
  return { pledge: p ?? null, attempts };
}

async function rpcClaim(s: Seed): Promise<ChargeClaimRow> {
  const [r] = await t.rows<Record<string, unknown>>("select * from claim_pledge_for_charge($1, $2, $3, $4)", [
    s.pledgeId,
    s.attemptKey,
    s.consentArg === undefined ? s.consentId : s.consentArg,
    s.version ?? "2.0",
  ]);
  return {
    claimed: r.claimed,
    refusalCode: r.refusal_code,
    attemptNumber: r.attempt_number,
    sendLaterAmountCents: r.send_later_amount_cents,
    currency: r.currency,
    stripeCustomerId: r.stripe_customer_id,
    stripePaymentMethodId: r.stripe_payment_method_id,
  } as ChargeClaimRow;
}

const drizzleClaim = (s: Seed) =>
  claimPledgeForCharge(t.db, {
    pledgeId: s.pledgeId,
    attemptKey: s.attemptKey,
    consentId: s.consentArg === undefined ? s.consentId : s.consentArg,
    consentTextVersion: s.version ?? "2.0",
  });

/** Seeds the scenario twice; runs the RPC on one copy and Drizzle on the other; both answers and both end states must match. */
async function claimParity(seed: () => Promise<Seed>, expected: string | "claimed") {
  const a = await seed();
  const b = await seed();
  const viaRpc = await rpcClaim(a);
  const viaDrizzle = await drizzleClaim(b);
  assert.deepEqual(viaDrizzle, viaRpc);
  assert.equal(viaRpc.claimed ? "claimed" : viaRpc.refusalCode, expected);
  assert.deepEqual(await pledgeState(b.pledgeId), await pledgeState(a.pledgeId));
}

const key = () => randomUUID();

describe("claim_pledge_for_charge → claimPledgeForCharge", () => {
  test("a chargeable pledge is claimed: charging, attempt 1, reservation written", async () => {
    await charging();
    await claimParity(async () => {
      const n = await nomination();
      const p = await claimable(n);
      return { ...p, attemptKey: key() };
    }, "claimed");
  });

  test("an unknown pledge", async () => {
    await charging();
    await claimParity(async () => ({ pledgeId: randomUUID(), consentId: null, attemptKey: key() }), "pledge_not_found");
  });

  for (const [label, on, settings] of [
    ["switch off", "false", "{\"maxAttempts\": 3}"],
    ["switch missing", null, "{\"maxAttempts\": 3}"],
    ["switch with a newline (btrim strips spaces only)", "true\n", "{\"maxAttempts\": 3}"],
    ["settings missing", "true", null],
    ["settings not JSON", "true", "{nope"],
    ["maxAttempts written 3.0", "true", "{\"maxAttempts\": 3.0}"],
    ["maxAttempts zero", "true", "{\"maxAttempts\": 0}"],
    ["maxAttempts a word", "true", "{\"maxAttempts\": \"three\"}"],
    ["settings an array", "true", "[3]"],
  ] as const) {
    test(`refuses charging_disabled: ${label}`, async () => {
      await charging(on, settings);
      await claimParity(async () => ({ ...(await claimable(await nomination())), attemptKey: key() }), "charging_disabled");
    });
  }

  for (const [label, on, settings] of [
    ["switch ' TRUE ' with spaces", " TRUE ", "{\"maxAttempts\": 3}"],
    ["maxAttempts as a string", "true", "{\"maxAttempts\": \" 2 \"}"],
  ] as const) {
    test(`still claims: ${label}`, async () => {
      await charging(on, settings);
      await claimParity(async () => ({ ...(await claimable(await nomination())), attemptKey: key() }), "claimed");
    });
  }

  const refusals: [string, string, (n: Nomination) => Promise<Seed>][] = [
    ["charged", "charge_already_settled", async (n) => ({ ...(await claimable(n, { conditional_status: "charged" })), attemptKey: key() })],
    ["refunded", "charge_already_settled", async (n) => ({ ...(await claimable(n, { status: "refunded", conditional_status: "refunded" })), attemptKey: key() })],
    ["already charging", "charge_already_settled", async (n) => ({ ...(await claimable(n, { conditional_status: "charging" })), attemptKey: key() })],
    [
      "a dangling reservation",
      "charge_outcome_unknown",
      async (n) => {
        const p = await claimable(n);
        await t.insert("podcast_pledge_charge_attempts", { pledge_id: p.pledgeId, purpose: "conditional_charge", attempt_key: key() });
        return { ...p, attemptKey: key() };
      },
    ],
    ["revocation requested", "revocation_requested", async (n) => ({ ...(await claimable(n, { revocation_requested_at: daysFromNow(-1) })), attemptKey: key() })],
    [
      "reaffirmation required",
      "reaffirmation_required",
      async (n) => ({ ...(await claimable(n, { reaffirmation_required_at: daysFromNow(-1), reaffirmation_reason: "card_brand_changed" })), attemptKey: key() }),
    ],
    [
      "no consent",
      "consent_missing",
      async (n) => {
        const p = await claimable(n);
        await t.pg.query("update podcast_pledges set current_consent_id = null where id = $1", [p.pledgeId]);
        return { ...p, attemptKey: key() };
      },
    ],
    ["another consent named", "consent_superseded", async (n) => ({ ...(await claimable(n)), consentArg: randomUUID(), attemptKey: key() })],
    ["no consent named", "consent_superseded", async (n) => ({ ...(await claimable(n)), consentArg: null, attemptKey: key() })],
    ["consent version moved", "consent_version_mismatch", async (n) => ({ ...(await claimable(n)), version: "1.0", attemptKey: key() })],
    ["amount drifted", "consent_terms_mismatch", async (n) => ({ ...(await claimable(n, {}, { total_amount_cents: 999 })), attemptKey: key() })],
    ["amount with a fraction", "consent_terms_mismatch", async (n) => ({ ...(await claimable(n, {}, { total_amount_cents: 10000.5 })), attemptKey: key() })],
    ["EIN missing from the snapshot", "consent_terms_mismatch", async (n) => ({ ...(await claimable(n, {}, { beneficiary_ein: undefined })), attemptKey: key() })],
    ["assignment drifted", "consent_terms_mismatch", async (n) => ({ ...(await claimable(n, {}, { beneficiary_assignment_id: randomUUID() })), attemptKey: key() })],
    ["no saved card", "pledge_state_not_chargeable", async (n) => ({ ...(await claimable(n, { stripe_payment_method_id: null })), attemptKey: key() })],
    ["no customer", "pledge_state_not_chargeable", async (n) => ({ ...(await claimable(n, { stripe_customer_id: null })), attemptKey: key() })],
    ["declined (failed)", "pledge_state_not_chargeable", async (n) => ({ ...(await claimable(n, { conditional_status: "failed" })), attemptKey: key() })],
    ["window closed", "pledge_window_closed", async (n) => ({ ...(await claimable(n, { expires_at: daysFromNow(-1) })), attemptKey: key() })],
    ["episode not confirmed", "episode_not_confirmed", async () => ({ ...(await claimable(await nomination({ confirmed: false }))), attemptKey: key() })],
    ["budget spent", "attempt_budget_exhausted", async (n) => ({ ...(await claimable(n, { conditional_charge_attempt_count: 3 })), attemptKey: key() })],
    [
      "attempt key already used",
      "attempt_key_conflict",
      async (n) => {
        const p = await claimable(n);
        const used = key();
        const other = await claimable(await nomination());
        await t.insert("podcast_pledge_charge_attempts", { pledge_id: other.pledgeId, purpose: "setup", attempt_key: used, status: "succeeded" });
        return { ...p, attemptKey: used };
      },
    ],
    [
      "several guards fail: the ladder reports the first (revocation over window and card)",
      "revocation_requested",
      async (n) => ({ ...(await claimable(n, { revocation_requested_at: daysFromNow(-1), expires_at: daysFromNow(-1), stripe_payment_method_id: null })), attemptKey: key() }),
    ],
    [
      "several guards fail: settled over revocation",
      "charge_already_settled",
      async (n) => ({ ...(await claimable(n, { conditional_status: "charged", revocation_requested_at: daysFromNow(-1) })), attemptKey: key() }),
    ],
  ];
  for (const [label, code, seed] of refusals) {
    test(`refuses ${code}: ${label}`, async () => {
      await charging();
      await claimParity(async () => seed(await nomination()), code);
    });
  }

  test("a show-level (no nominee) pledge needs a show-level confirmation", async () => {
    await charging();
    await claimParity(async () => ({ ...(await claimable(await nomination({ nominee: false }))), attemptKey: key() }), "claimed");
  });

  test("the second claim on the same pledge is settled, not charged twice", async () => {
    await charging();
    const n = await nomination();
    const p = await claimable(n);
    const first = await claimPledgeForCharge(t.db, { pledgeId: p.pledgeId, attemptKey: key(), consentId: p.consentId, consentTextVersion: "2.0" });
    const second = await claimPledgeForCharge(t.db, { pledgeId: p.pledgeId, attemptKey: key(), consentId: p.consentId, consentTextVersion: "2.0" });
    assert.equal(first.claimed, true);
    assert.deepEqual([second.claimed, second.refusalCode], [false, "charge_already_settled"]);
    const state = await pledgeState(p.pledgeId);
    assert.equal(state.attempts.length, 1);
  });

  test("an empty attempt key throws before anything is read, as the RPC raises", async () => {
    await assert.rejects(t.rows("select * from claim_pledge_for_charge($1, $2, $3, $4)", [randomUUID(), "  ", null, "2.0"]));
    await assert.rejects(claimPledgeForCharge(t.db, { pledgeId: randomUUID(), attemptKey: "  ", consentId: null, consentTextVersion: "2.0" }));
  });
});

describe("the fail-closed config readers", () => {
  test("the switch reads like lower(btrim(value)) = 'true'", () => {
    assert.equal(chargingSwitchOn("true"), true);
    assert.equal(chargingSwitchOn("  TrUe "), true);
    assert.equal(chargingSwitchOn("true\n"), false);
    assert.equal(chargingSwitchOn("1"), false);
    assert.equal(chargingSwitchOn(null), false);
  });
  test("maxAttempts reads integers only", () => {
    assert.equal(readMaxAttempts("{\"maxAttempts\": 3}"), 3);
    assert.equal(readMaxAttempts("{\"maxAttempts\": \"4\"}"), 4);
    assert.equal(readMaxAttempts("{\"maxAttempts\": 3.0}"), null);
    assert.equal(readMaxAttempts("{\"maxAttempts\": 1e2}"), null);
    assert.equal(readMaxAttempts("{\"maxAttempts\": 2, \"maxAttempts\": 5}"), 5);
    assert.equal(readMaxAttempts("[]"), null);
    assert.equal(readMaxAttempts(null), null);
    assert.throws(() => readMaxAttempts("{\"maxAttempts\": 99999999999}"));
  });
});

describe("revoke_pledge → revokePledgeRow", () => {
  async function revokeParity(over: Record<string, unknown>, expected: { revoked: boolean; refusalCode: string | null; revocationRequested: boolean }, actor: "user" | "admin" = "user", reason: string | null = "fan") {
    const seed = async () => (await claimable(await nomination(), over)).pledgeId;
    const a = await seed();
    const b = await seed();
    const [r] = await t.rows<Record<string, unknown>>("select * from revoke_pledge($1, $2, $3, $4)", [a, null, actor, reason]);
    const viaRpc = { revoked: r.revoked, refusalCode: r.refusal_code, revocationRequested: r.revocation_requested };
    const viaDrizzle = await revokePledgeRow(t.db, { pledgeId: b, actorType: actor, reason });
    assert.deepEqual(viaDrizzle, viaRpc);
    assert.deepEqual(viaRpc, expected);
    assert.deepEqual(await pledgeState(b), await pledgeState(a));
  }

  for (const cond of ["active", "scheduled_for_charge", "failed"]) {
    test(`revokes (confirmed, ${cond})`, () => revokeParity({ conditional_status: cond }, { revoked: true, refusalCode: null, revocationRequested: true }));
  }
  test("an admin revocation with a reason", () => revokeParity({}, { revoked: true, refusalCode: null, revocationRequested: true }, "admin", "chargeback"));
  test("already canceled answers success and changes nothing", () =>
    revokeParity({ status: "canceled", conditional_status: "canceled" }, { revoked: true, refusalCode: null, revocationRequested: false }));
  test("mid-charge records the request and does not transition", () =>
    revokeParity({ conditional_status: "charging" }, { revoked: false, refusalCode: "charge_in_flight", revocationRequested: true }));
  test("a draft is not revocable", () =>
    revokeParity({ status: "pending", conditional_status: "none" }, { revoked: false, refusalCode: "pledge_not_revocable", revocationRequested: false }));
  test("an expired pledge is not revocable", () =>
    revokeParity({ status: "expired", conditional_status: "expired" }, { revoked: false, refusalCode: "pledge_not_revocable", revocationRequested: false }));
  test("a charged pledge is not revocable", () =>
    revokeParity({ conditional_status: "charged" }, { revoked: false, refusalCode: "pledge_not_revocable", revocationRequested: false }));
  test("an unknown pledge", async () => {
    const id = randomUUID();
    const [r] = await t.rows<Record<string, unknown>>("select * from revoke_pledge($1, $2, $3, $4)", [id, null, "user", null]);
    assert.deepEqual(await revokePledgeRow(t.db, { pledgeId: id, actorType: "user", reason: null }), {
      revoked: r.revoked,
      refusalCode: r.refusal_code,
      revocationRequested: r.revocation_requested,
    });
  });
  test("an admin without a reason, or a bad actor type, throws in both", async () => {
    const { pledgeId } = await claimable(await nomination());
    await assert.rejects(t.rows("select * from revoke_pledge($1, $2, $3, $4)", [pledgeId, null, "admin", " "]));
    await assert.rejects(revokePledgeRow(t.db, { pledgeId, actorType: "admin", reason: " " }));
    await assert.rejects(t.rows("select * from revoke_pledge($1, $2, $3, $4)", [pledgeId, null, "robot", "x"]));
    await assert.rejects(revokePledgeRow(t.db, { pledgeId, actorType: "robot" as "user", reason: "x" }));
  });
});

describe("the lifecycle writes", () => {
  async function stagingCopy(confirmed: boolean, nominee = true) {
    const n = await nomination({ confirmed, nominee });
    const ids: string[] = [];
    for (const cond of ["active", "active", "failed", "scheduled_for_charge"]) {
      ids.push((await claimable(n, { conditional_status: cond, backer_id: await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `b-${randomUUID()}` }) })).pledgeId);
    }
    ids.push((await claimable(n, { status: "pending", conditional_status: "none", backer_id: await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `b-${randomUUID()}` }) })).pledgeId);
    return { n, ids };
  }
  const states = async (ids: string[]) => Promise.all(ids.map(async (id) => (await pledgeState(id)).pledge));

  for (const [label, confirmed, nominee] of [
    ["a confirmed nomination", true, true],
    ["an unconfirmed nomination", false, true],
    ["a confirmed show-level pool", true, false],
  ] as const) {
    test(`stage_pledges_for_confirmed_episode: ${label}`, async () => {
      const a = await stagingCopy(confirmed, nominee);
      const b = await stagingCopy(confirmed, nominee);
      const [r] = await t.rows<{ staged_count: string | number }>("select * from stage_pledges_for_confirmed_episode($1, $2)", [a.n.podcastId, a.n.nomineeId]);
      const viaDrizzle = await stagePledgesForConfirmedEpisode(t.db, { podcastId: b.n.podcastId, nomineeProfileId: b.n.nomineeId });
      assert.equal(viaDrizzle, Number(r.staged_count));
      assert.deepEqual(await states(b.ids), await states(a.ids));
    });
  }

  async function remindersCopy(over: Record<string, unknown>) {
    const { pledgeId, consentId } = await claimable(await nomination(), over);
    const comm = (kind: string, status: string, nextAttemptAt: string) =>
      t.insert("podcast_pledge_communications", {
        pledge_id: pledgeId,
        consent_id: consentId,
        kind,
        status,
        next_attempt_at: nextAttemptAt,
        accepted_at: status === "accepted" ? daysFromNow(-1) : null,
        idempotency_key: randomUUID(),
        recipient_email: "fan@example.org",
        template_key: kind,
        template_version: "1",
        subject: "s",
        body_html: "h",
        body_text: "t",
        render_snapshot: {},
        content_hash: "c",
      });
    await comm("pledge_renewal_reminder", "pending", daysFromNow(5));
    await comm("pledge_renewal_reminder", "sending", daysFromNow(5));
    await comm("pledge_renewal_reminder", "accepted", daysFromNow(-1));
    await comm("pledge_expired", "pending", daysFromNow(10));
    await comm("pledge_expired", "pending", daysFromNow(60));
    await comm("pledge_affirmed", "pending", daysFromNow(0));
    return pledgeId;
  }
  const comms = (pledgeId: string) =>
    t.rows("select kind, status, suppression_reason, next_attempt_at > now() + interval '30 days' as late from podcast_pledge_communications where pledge_id = $1 order by kind, status, next_attempt_at", [pledgeId]);

  for (const [label, over, reason] of [
    ["a live pledge whose renewal moved the date", { expires_at: daysFromNow(30) }, "pledge_renewed"],
    ["a revoked pledge", { status: "canceled", conditional_status: "canceled" }, "pledge_revoked"],
    ["an expired pledge (the lapse notice stays)", { status: "expired", conditional_status: "expired", expires_at: daysFromNow(-1) }, "  "],
    ["a charged pledge", { conditional_status: "charged" }, null],
  ] as const) {
    test(`cancel_pending_pledge_reminders: ${label}`, async () => {
      const a = await remindersCopy(over);
      const b = await remindersCopy(over);
      const [r] = await t.rows<{ canceled_count: string | number }>("select * from cancel_pending_pledge_reminders($1, $2)", [a, reason]);
      const viaDrizzle = await cancelPendingReminderRows(t.db, { pledgeId: b, reason });
      assert.equal(viaDrizzle, Number(r.canceled_count));
      assert.deepEqual(await comms(b), await comms(a));
    });
  }

  test("refresh_verified_organization_totals: charges, refunds, failures, an unpledged cause, a filter", async () => {
    async function ledgerCopy() {
      const n = await nomination();
      const lonely = await t.insert("verified_organizations", { name: `Lonely ${randomUUID()}`, website_url: "https://x", display_description: "d", total_raised_cents: 77, total_backers_count: 2 });
      const p1 = (await claimable(n, { conditional_status: "charged" })).pledgeId;
      const p2 = (await claimable(n, { backer_id: await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `b-${randomUUID()}` }), conditional_status: "charged" })).pledgeId;
      const p3 = (await claimable(n, { backer_id: await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `b-${randomUUID()}` }) })).pledgeId;
      const tx = (pledge_id: string, transaction_type: string, amount_cents: number, status: string) =>
        t.insert("podcast_pledge_transactions", { pledge_id, transaction_type, amount_cents, status });
      await tx(p1, "send_later_charge", 10000, "succeeded");
      await tx(p1, "refund", 2500, "succeeded");
      await tx(p2, "send_later_charge", 5000, "succeeded");
      await tx(p2, "send_later_charge", 5000, "failed");
      await tx(p3, "refund", 100, "pending");
      return { org: n.orgId, lonely };
    }
    const orgs = (ids: string[]) => t.rows("select total_raised_cents, total_backers_count from verified_organizations where id = any($1) order by array_position($1, id)", [ids]);
    const a = await ledgerCopy();
    const b = await ledgerCopy();
    await t.rows("select refresh_verified_organization_totals($1)", [[a.org, a.lonely]]);
    await refreshOrganizationTotals(t.db, [b.org, b.lonely]);
    assert.deepEqual(await orgs([b.org, b.lonely]), await orgs([a.org, a.lonely]));
    assert.deepEqual(await orgs([a.org, a.lonely]), [
      { total_raised_cents: 12500, total_backers_count: 2 },
      { total_raised_cents: 0, total_backers_count: 0 },
    ]);
    // Unfiltered: every organization, both paths agree on all of them.
    await t.rows("select refresh_verified_organization_totals()");
    const all = await t.rows("select id, total_raised_cents, total_backers_count from verified_organizations order by id");
    await refreshOrganizationTotals(t.db);
    assert.deepEqual(await t.rows("select id, total_raised_cents, total_backers_count from verified_organizations order by id"), all);
  });

  test("nomination_episode_confirmed and nomination_pledging_closed", async () => {
    const n = await nomination();
    const show = await nomination({ nominee: false, confirmed: false });
    await t.insert("nomination_pledge_closures", { podcast_id: show.podcastId, nominee_profile_id: null, reason: "closed" });
    const revoked = await nomination({ confirmed: false });
    await t.insert("nomination_episode_confirmations", { podcast_id: revoked.podcastId, nominee_profile_id: revoked.nomineeId, episode_url: "u", revoked_at: daysFromNow(-1) });
    const reopened = await nomination();
    await t.insert("nomination_pledge_closures", { podcast_id: reopened.podcastId, nominee_profile_id: reopened.nomineeId, reason: "r", reopened_at: daysFromNow(-1) });
    const cases: [string, string | null][] = [
      [n.podcastId, n.nomineeId],
      [n.podcastId, null],
      [show.podcastId, null],
      [show.podcastId, randomUUID()],
      [revoked.podcastId, revoked.nomineeId],
      [reopened.podcastId, reopened.nomineeId],
    ];
    for (const [podcastId, nomineeProfileId] of cases) {
      const [c] = await t.rows<{ v: boolean }>("select nomination_episode_confirmed($1, $2) as v", [podcastId, nomineeProfileId]);
      const [cl] = await t.rows<{ v: boolean }>("select nomination_pledging_closed($1, $2) as v", [podcastId, nomineeProfileId]);
      assert.equal(await isNominationEpisodeConfirmed(t.db, { podcastId, nomineeProfileId }), c.v, `confirmed ${podcastId}/${nomineeProfileId}`);
      assert.equal(await isNominationPledgingClosed(t.db, { podcastId, nomineeProfileId }), cl.v, `closed ${podcastId}/${nomineeProfileId}`);
    }
  });
});
