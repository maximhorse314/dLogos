// The public pledge and boost reads on Drizzle against the SQL functions they replace, on one
// fixture that covers public, private, declined, charged, canceled and draft pledges, a deleted
// backer, tied amounts, the legacy handle path and the pledging switch's tiers. `npm run test:pglite`.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPledgeTestDb, daysFromNow, pledgeRow, type PledgeTestDb } from "./_pledgeDb";
import {
  countBeneficiaryFreezes,
  getConfirmedPledgeTotal,
  getNominationPagePledging,
  getPledgedProfileIds,
  getPledgeLeaderboard,
  getPledgeTotalsByCause,
  getPublicPledgeTotals,
  listNominationPledgeTotals,
  listPublicPledgeActivity,
} from "@/services/pledges/public";
import { findBeneficiariesBySlug } from "@/services/pledges/beneficiaryReads";
import { getBoostedProfileIds, getBoostSummary, getNominationPageBoosting } from "@/services/boosts/reads";
import { getBackerPaidBoost, getBoostStatus, hasPaidBackerBoost } from "@/services/boosts/status";
import { listPaidBoosts } from "@/services/boosts";
import { hasConfirmedBackerPledge } from "@/services/pledges/reads";
import { listPledgeCommunications } from "@/services/pledges/listPledgeCommunications";
import { isAppError } from "@/lib/errors";

let t: PledgeTestDb;
/** Row ids the backer reads ask about. */
const kept: Record<string, string> = {};
const id = () => randomUUID();

const ids = {
  show: id(),
  other: id(),
  off: id(),
  overridden: id(),
  nominee: id(),
  nominee2: id(),
  ann: id(),
  bob: id(),
  cy: id(),
  dee: id(),
  eve: id(),
  fay: id(),
  gus: id(),
  orgA: id(),
  orgB: id(),
  orgGone: id(),
};

/** Dates and timestamp text as ISO, bigints and numeric strings as numbers: the drivers differ there, the facts do not. */
function norm(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d/.test(value)) return new Date(value.replace(" ", "T").replace(/\+(\d\d)$/, "+$1:00")).toISOString();
  if (typeof value === "string" && /^-?\d+$/.test(value) && value.length < 15) return Number(value);
  if (Array.isArray(value)) return value.map(norm);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, norm(v)]));
  return value;
}

const person = (pid: string, over: Record<string, unknown> = {}) =>
  t.insert("profiles", { id: pid, email: `${pid}@x.test`, slug: `p-${pid.slice(0, 8)}`, ...over });

before(async () => {
  t = await createPledgeTestDb([
    "pledge_on_leaderboard",
    "pledge_freezes_beneficiary",
    "nomination_pledge_enabled",
    "get_nomination_pledge_leaderboard",
    "get_nomination_page_pledging",
    "get_public_podcast_pledge_stats",
    "get_podcast_pledge_stats",
    "get_nomination_pledge_totals",
    "get_public_nomination_pledge_totals_by_cause",
    "get_public_pledge_activity",
    "get_nomination_pledged_profile_ids",
    "nomination_beneficiary_freeze_counts_by_org",
    "get_nomination_page_beneficiary",
    "get_nomination_boost_summary",
    "get_nomination_page_boosting",
    "get_nomination_boosted_profile_ids",
  ]);
  await t.insert("podcasts", { id: ids.show, name: "The Show", slug: "the-show", page_config: { pledge_enabled: true } });
  await t.insert("podcasts", { id: ids.other, name: "Other", slug: "other", page_config: { pledge_enabled: true, boost_enabled: "yes" } });
  await t.insert("podcasts", { id: ids.off, name: "Off", slug: "off", page_config: { pledge_enabled: false, boost_enabled: false } });
  await t.insert("podcasts", { id: ids.overridden, name: "Overridden", slug: "overridden", page_config: { pledge_enabled: false } });
  await person(ids.nominee, { first_name: "Nia", last_name: "Nominee", x_handle: "@nia", slug: "nia" });
  await person(ids.nominee2, { username: "two", slug: "two" });
  await person(ids.ann, { first_name: "Ann", last_name: "Lee", image_url: "ann.png" });
  await person(ids.bob, { username: "bobby" });
  await person(ids.cy, { first_name: "Cy" });
  await person(ids.dee, { first_name: "Dee" });
  await person(ids.eve, { first_name: " ", last_name: " " });
  await person(ids.fay, { first_name: "Fay" });
  await person(ids.gus, { first_name: "Gus" });
  await t.insert("podcast_nomination_metadata", { podcast_id: ids.overridden, nominee_profile_id: ids.nominee, pledge_enabled: true });

  const org = (oid: string, name: string, active = true) =>
    t.insert("verified_organizations", { id: oid, name, website_url: "https://x.org", display_description: "d", ein: name.slice(0, 9), is_501c3_verified: true, is_active: active });
  await org(ids.orgA, "Org Alpha");
  await org(ids.orgB, "Org Beta");
  await org(ids.orgGone, "Org Gone", false);

  const pledge = (podcast: string, over: Record<string, unknown>) =>
    t.insert("podcast_pledges", pledgeRow(podcast, { nominee_profile_id: ids.nominee, recipient_organization_id: ids.orgA, ...over }));
  kept.annPledge = await pledge(ids.show, { backer_id: ids.ann, total_amount_cents: 5000, fee_cents: 200, created_at: daysFromNow(-10), customer_name: "Ann typed" });
  await pledge(ids.show, { backer_id: ids.bob, total_amount_cents: 5000, fee_cents: 200, conditional_status: "charged", created_at: daysFromNow(-9) });
  await pledge(ids.show, { backer_id: ids.cy, total_amount_cents: 7000, fee_cents: 200, is_public: false, created_at: daysFromNow(-11), recipient_organization_id: ids.orgB });
  await pledge(ids.show, { backer_id: ids.dee, total_amount_cents: 3000, fee_cents: 200, conditional_status: "failed", created_at: daysFromNow(-8) });
  await pledge(ids.show, { backer_id: null, total_amount_cents: 2000, fee_cents: 100, customer_name: "Zed Deleted", created_at: daysFromNow(-7) });
  await pledge(ids.show, { backer_id: null, total_amount_cents: 2000, fee_cents: 100, customer_name: "z@mail.test", created_at: daysFromNow(-6) });
  await pledge(ids.show, { backer_id: ids.eve, total_amount_cents: 9000, fee_cents: 200, status: "canceled", conditional_status: "canceled", created_at: daysFromNow(-5) });
  kept.fayDraft = await pledge(ids.show, { backer_id: ids.fay, total_amount_cents: 4000, fee_cents: 200, status: "pending", conditional_status: "none", created_at: daysFromNow(-4) });
  await pledge(ids.show, { backer_id: ids.gus, total_amount_cents: 1000, fee_cents: 100, nominee_profile_id: null, x_handle: "@nia", created_at: daysFromNow(-3) });
  await pledge(ids.show, { backer_id: ids.eve, total_amount_cents: 6000, fee_cents: 200, status: "refunded", conditional_status: "refunded", created_at: daysFromNow(-2) });
  await pledge(ids.other, { backer_id: ids.ann, total_amount_cents: 1500, fee_cents: 100, nominee_profile_id: ids.nominee2, created_at: daysFromNow(-1.01) });
  await pledge(ids.off, { backer_id: ids.bob, total_amount_cents: 2500, fee_cents: 100, created_at: daysFromNow(-1.02) });
  await pledge(ids.overridden, { backer_id: ids.cy, total_amount_cents: 2500, fee_cents: 100, created_at: daysFromNow(-1.03) });
  const deleted = await pledge(ids.other, { backer_id: ids.gus, total_amount_cents: 2500, fee_cents: 100, status: "canceled", conditional_status: "canceled", created_at: daysFromNow(-1) });
  await t.insert("podcast_pledge_transactions", { pledge_id: deleted, transaction_type: "send_later_charge", amount_cents: 2500, status: "succeeded" });

  const boost = (podcast: string, over: Record<string, unknown>) =>
    t.insert("nomination_boosts", { podcast_id: podcast, nominee_profile_id: ids.nominee, amount_cents: 500, status: "paid", paid_at: daysFromNow(-2), x_handle: "@nia", ...over });
  kept.annBoost = await boost(ids.show, { profile_id: ids.ann, amount_cents: 700, paid_at: daysFromNow(-5), metadata: { booster_name: " Ann B. " } });
  await boost(ids.show, { profile_id: ids.ann, amount_cents: 300, paid_at: daysFromNow(-1) });
  await boost(ids.show, { profile_id: ids.bob, amount_cents: 900, paid_at: daysFromNow(-3) });
  await boost(ids.show, { profile_id: null, amount_cents: 400, paid_at: daysFromNow(-4), metadata: { booster_name: "Anon Name" } });
  kept.cyPending = await boost(ids.show, { profile_id: ids.cy, amount_cents: 999, status: "pending", paid_at: null });
  await boost(ids.other, { profile_id: ids.ann, amount_cents: 100 });
  await boost(ids.off, { profile_id: ids.ann, amount_cents: 100 });
});

describe("pledge reads", () => {
  test("get_nomination_pledge_leaderboard", async () => {
    for (const limit of [10, 2, 0, 500]) {
      const rpc = await t.rows("select * from get_nomination_pledge_leaderboard($1, $2, null, $3)", [ids.show, ids.nominee, limit]);
      const drizzle = await getPledgeLeaderboard(t.db, { podcastId: ids.show, nomineeProfileId: ids.nominee, limit });
      assert.deepEqual(norm(drizzle), norm(rpc), `limit ${limit}`);
    }
    const all = await getPledgeLeaderboard(t.db, { podcastId: ids.show, nomineeProfileId: ids.nominee });
    assert.deepEqual(
      all.map((r) => [r.display_name, r.total_amount_cents, r.is_founder]),
      [["Ann Lee", 5000, false], ["bobby", 5000, false], ["Zed Deleted", 2000, false], ["A backer", 2000, false]],
    );
  });

  test("get_nomination_page_pledging (on, off, overridden on, unknown show, unknown nominee)", async () => {
    for (const [podcastSlug, nomineeSlug] of [["the-show", "nia"], ["off", "nia"], ["overridden", "nia"], ["nope", "nia"], ["the-show", "nobody"]]) {
      const [r] = await t.rows<{ v: unknown }>("select get_nomination_page_pledging($1, $2, $3) as v", [podcastSlug, nomineeSlug, 10]);
      const drizzle = await getNominationPagePledging(t.db, { podcastSlug, nomineeSlug, limit: 10 });
      assert.deepEqual(norm(drizzle), norm(r.v), `${podcastSlug}/${nomineeSlug}`);
    }
  });

  test("get_nomination_page_pledging with pledging on by default", async () => {
    await t.pg.query("insert into app_configs (key, value) values ('pledge_enabled_by_default', 'true')");
    await t.pg.query("update podcasts set page_config = '{}'::jsonb where id = $1", [ids.other]);
    const [r] = await t.rows<{ v: unknown }>("select get_nomination_page_pledging('other', 'two', 10) as v");
    assert.deepEqual(norm(await getNominationPagePledging(t.db, { podcastSlug: "other", nomineeSlug: "two" })), norm(r.v));
    assert.equal((r.v as { pledge_enabled: boolean }).pledge_enabled, true);
    await t.pg.query("delete from app_configs where key = 'pledge_enabled_by_default'");
    await t.pg.query("update podcasts set page_config = '{\"pledge_enabled\": true, \"boost_enabled\": \"yes\"}'::jsonb where id = $1", [ids.other]);
  });

  // A person is named by profile id (never the X handle), so the functions' legacy handle argument
  // is not carried over: each case runs the function with no handle.
  test("get_public_podcast_pledge_stats (by id, whole show)", async () => {
    const cases: [string, string | null][] = [
      [ids.show, ids.nominee],
      [ids.show, null],
      [ids.other, ids.nominee2],
      [ids.show, id()],
    ];
    for (const [podcastId, nomineeProfileId] of cases) {
      const [r] = await t.rows("select * from get_public_podcast_pledge_stats($1, $2, $3)", [podcastId, nomineeProfileId, null]);
      assert.deepEqual(norm(await getPublicPledgeTotals(t.db, { podcastId, nomineeProfileId })), norm(r), String(nomineeProfileId));
    }
  });

  test("get_podcast_pledge_stats (the product snapshot): the whole show, or one nominee by profile id", async () => {
    const [show] = await t.rows("select * from get_podcast_pledge_stats($1, $2)", [ids.show, null]);
    assert.deepEqual(norm(await getConfirmedPledgeTotal(t.db, { podcastId: ids.show })), norm(show));
    const [mine] = await t.rows<{ total: string; n: string; backers: string }>(
      "select coalesce(sum(total_amount_cents), 0)::bigint as total, count(*)::bigint as n, count(distinct backer_id)::bigint as backers from podcast_pledges where podcast_id = $1 and nominee_profile_id = $2 and status = 'confirmed'",
      [ids.show, ids.nominee],
    );
    assert.deepEqual(await getConfirmedPledgeTotal(t.db, { podcastId: ids.show, nomineeProfileId: ids.nominee }), {
      total_amount_cents: Number(mine.total),
      pledge_count: Number(mine.n),
      unique_backers: Number(mine.backers),
    });
  });

  test("get_nomination_pledge_totals (by shows, by nominees, both, neither)", async () => {
    const sort = (rows: unknown[]) => (norm(rows) as Record<string, string>[]).sort((a, b) => `${a.podcast_id}${a.nominee_profile_id}`.localeCompare(`${b.podcast_id}${b.nominee_profile_id}`));
    for (const [podcastIds, nomineeProfileIds] of [
      [[ids.show, ids.other], []],
      [[], [ids.nominee, ids.nominee2]],
      [[ids.show], [ids.nominee]],
      [[], []],
    ] as [string[], string[]][]) {
      const rpc = await t.rows("select * from get_nomination_pledge_totals($1, $2)", [podcastIds.length ? podcastIds : null, nomineeProfileIds.length ? nomineeProfileIds : null]);
      assert.deepEqual(sort(await listNominationPledgeTotals(t.db, { podcastIds, nomineeProfileIds })), sort(rpc));
    }
  });

  test("get_public_nomination_pledge_totals_by_cause", async () => {
    const sort = (rows: unknown[]) => (norm(rows) as Record<string, string>[]).sort((a, b) => a.organization_id.localeCompare(b.organization_id));
    const rpc = await t.rows("select * from get_public_nomination_pledge_totals_by_cause($1, $2)", [ids.show, ids.nominee]);
    assert.deepEqual(sort(await getPledgeTotalsByCause(t.db, { podcastId: ids.show, nomineeProfileId: ids.nominee })), sort(rpc));
  });

  test("get_public_pledge_activity (site, show, nomination, limits)", async () => {
    const cases: [number | null, string | null, string | null][] = [
      [10, null, null],
      [2, null, null],
      [null, null, null],
      [100, ids.show, null],
      [10, ids.show, ids.nominee],
      [0, null, null],
    ];
    for (const [limit, podcastId, nomineeProfileId] of cases) {
      const rpc = await t.rows("select * from get_public_pledge_activity($1, $2, $3, $4)", [limit, podcastId, nomineeProfileId, null]);
      assert.deepEqual(norm(await listPublicPledgeActivity(t.db, { limit, podcastId, nomineeProfileId })), norm(rpc), JSON.stringify([limit, podcastId, nomineeProfileId]));
    }
  });

  test("get_nomination_pledged_profile_ids (on, off, overridden, no ids)", async () => {
    const asMap = (rows: Record<string, unknown>[]) => new Map(rows.map((r) => [String(r.profile_id), Number(r.amount_cents)]));
    const centsOf = (read: Map<string, { cents: number }>) => new Map(Array.from(read, ([id, money]) => [id, money.cents]));
    for (const [podcastId, profileIds] of [
      [ids.show, [ids.ann, ids.bob, ids.cy, ids.dee, ids.eve]],
      [ids.off, [ids.bob]],
      [ids.overridden, [ids.cy]],
      [ids.show, []],
    ] as [string, string[]][]) {
      const rpc = await t.rows<Record<string, unknown>>("select * from get_nomination_pledged_profile_ids($1, $2, $3)", [podcastId, ids.nominee, profileIds]);
      assert.deepEqual(centsOf(await getPledgedProfileIds(t.db, { podcastId, nomineeProfileId: ids.nominee, profileIds })), asMap(rpc));
    }
  });

  test("nomination_beneficiary_freeze_counts_by_org", async () => {
    const sort = (rows: unknown[]) => (norm(rows) as Record<string, string>[]).map((r) => JSON.stringify(Object.values(r))).sort();
    const rpc = await t.rows("select out_podcast_id as podcast_id, out_nominee_key as nominee_key, out_organization_id as organization_id, out_freezing_pledge_count as freezing_pledge_count from nomination_beneficiary_freeze_counts_by_org($1)", [[ids.show, ids.other, ids.off]]);
    assert.deepEqual(sort(await countBeneficiaryFreezes(t.db, [ids.show, ids.other, ids.off])), sort(rpc));
  });
});

describe("the beneficiary by slugs", () => {
  async function compare(podcastSlug: string, nomineeSlug: string) {
    const [r] = await t.rows<{ v: { beneficiaries?: Record<string, unknown>[] } | null }>("select get_nomination_page_beneficiary($1, $2) as v", [podcastSlug, nomineeSlug]);
    const drizzle = await findBeneficiariesBySlug(t.db, { podcastSlug, nomineeSlug });
    assert.deepEqual(norm(drizzle), norm(r.v?.beneficiaries ?? null), `${podcastSlug}/${nomineeSlug}`);
  }

  test("tiers: none set, global default, show default, the nomination's own, ineligible, pledging off", async () => {
    await compare("the-show", "nia"); // nothing assigned, no default: refused
    await t.pg.query("insert into app_configs (key, value) values ('pledge_default_organization_id', $1)", [ids.orgB]);
    await compare("the-show", "nia"); // the global default
    await t.insert("nomination_beneficiaries", { podcast_id: ids.show, nominee_profile_id: null, organization_id: ids.orgA, organization_name_snapshot: "Snap A", position: 1, set_by_role: "podcaster" });
    await compare("the-show", "nia"); // the show's default
    await compare("the-show", "nobody"); // an unknown nominee reads the show's tier
    await t.insert("nomination_beneficiaries", { podcast_id: ids.show, nominee_profile_id: ids.nominee, organization_id: ids.orgB, organization_name_snapshot: "Snap B", position: 2, chosen_by: "fans" });
    await t.insert("nomination_beneficiaries", { podcast_id: ids.show, nominee_profile_id: ids.nominee, organization_id: ids.orgGone, organization_name_snapshot: "Gone", position: 1 });
    await compare("the-show", "nia"); // own tier, the ineligible one dropped
    await t.pg.query("delete from nomination_beneficiaries where organization_id = $1 and nominee_profile_id = $2 and organization_id <> $3", [ids.orgB, ids.nominee, ids.orgGone]);
    await compare("the-show", "nia"); // own tier, every organization ineligible: refused, no fall-through
    await compare("off", "nia"); // pledging off
    await compare("nope", "nia"); // unknown show
    await t.pg.query("delete from app_configs where key = 'pledge_default_organization_id'");
  });
});

describe("boost reads", () => {
  test("get_nomination_boost_summary (by nominee profile id, or neither)", async () => {
    for (const [podcastId, nomineeProfileId] of [
      [ids.show, ids.nominee],
      [ids.off, ids.nominee],
      [ids.show, null],
    ] as [string, string | null][]) {
      const [r] = await t.rows("select * from get_nomination_boost_summary($1, $2, $3)", [podcastId, null, nomineeProfileId]);
      assert.deepEqual(norm(await getBoostSummary(t.db, { podcastId, nomineeProfileId })), norm(r), String(nomineeProfileId));
    }
  });

  test("get_nomination_page_boosting (viewer, no viewer, limits, off, string flag, unknowns)", async () => {
    for (const [podcastSlug, nomineeSlug, limit, viewer] of [
      ["the-show", "nia", 10, null],
      ["the-show", "nia", 2, ids.ann],
      ["the-show", "nia", 0, ids.bob],
      ["the-show", "nia", null, null],
      ["off", "nia", 10, null],
      ["other", "nia", 10, ids.ann],
      ["nope", "nia", 10, null],
      ["the-show", "nobody", 10, null],
    ] as [string, string, number | null, string | null][]) {
      const [r] = await t.rows<{ v: unknown }>("select get_nomination_page_boosting($1, $2, $3, $4) as v", [podcastSlug, nomineeSlug, limit, viewer]);
      const drizzle = await getNominationPageBoosting(t.db, { podcastSlug, nomineeSlug, limit, viewerProfileId: viewer });
      assert.deepEqual(norm(drizzle), norm(r.v), `${podcastSlug}/${nomineeSlug}/${limit}/${viewer}`);
    }
  });

  test("get_nomination_boosted_profile_ids (on, off, no ids)", async () => {
    const asMap = (rows: Record<string, unknown>[]) => new Map(rows.map((r) => [String(r.profile_id), Number(r.amount_cents)]));
    const centsOf = (read: Map<string, { cents: number }>) => new Map(Array.from(read, ([id, money]) => [id, money.cents]));
    for (const [podcastId, profileIds] of [
      [ids.show, [ids.ann, ids.bob, ids.cy]],
      [ids.off, [ids.ann]],
      [ids.show, []],
    ] as [string, string[]][]) {
      const rpc = await t.rows<Record<string, unknown>>("select * from get_nomination_boosted_profile_ids($1, $2, $3)", [podcastId, ids.nominee, profileIds]);
      assert.deepEqual(centsOf(await getBoostedProfileIds(t.db, { podcastId, nomineeProfileId: ids.nominee, profileIds })), asMap(rpc));
    }
  });

  // Beyond the RPCs: the signer reads also stamp the money with its own time, so a supporters list
  // never shows a pledge or boost at the signer's earlier vote time (BLD-2578).
  test("signer money carries the latest boost's paid_at and the pledge row's created_at", async () => {
    const subject = { podcastId: ids.show, nomineeProfileId: ids.nominee, profileIds: [ids.ann] };
    // Epoch milliseconds: the raw driver value drops the fraction of a second.
    const at = async (query: string, params: unknown[]) => new Date(Number((await t.rows<{ ms: unknown }>(query, params))[0].ms)).toISOString();
    const boostAt = await at("select extract(epoch from max(paid_at)) * 1000 as ms from nomination_boosts where podcast_id = $1 and profile_id = $2 and status = 'paid'", [ids.show, ids.ann]);
    const pledgeAt = await at("select extract(epoch from created_at) * 1000 as ms from podcast_pledges where id = $1", [kept.annPledge]);
    assert.equal((await getBoostedProfileIds(t.db, subject)).get(ids.ann)?.lastAt, boostAt, "the later of Ann's two boosts");
    assert.equal((await getPledgedProfileIds(t.db, subject)).get(ids.ann)?.lastAt, pledgeAt);
  });
});

// No SQL function behind these: each replaces a supabase-js filter chain, asserted on the same fixture.
describe("backer reads (the old PostgREST filters)", () => {
  test("hasConfirmedBackerPledge: own confirmed pledge on the pair only", async () => {
    const subject = { profileId: ids.ann, pledgeId: kept.annPledge, podcastId: ids.show, nomineeProfileId: ids.nominee };
    assert.equal(await hasConfirmedBackerPledge(t.db, subject), true);
    assert.equal(await hasConfirmedBackerPledge(t.db, { ...subject, profileId: ids.bob }), false, "someone else's");
    assert.equal(await hasConfirmedBackerPledge(t.db, { ...subject, podcastId: ids.other }), false, "another show");
    assert.equal(await hasConfirmedBackerPledge(t.db, { ...subject, nomineeProfileId: ids.nominee2 }), false, "another nominee");
    assert.equal(await hasConfirmedBackerPledge(t.db, { ...subject, profileId: ids.fay, pledgeId: kept.fayDraft }), false, "a draft");
    assert.equal(await hasConfirmedBackerPledge(t.db, { ...subject, pledgeId: "not-an-id" }), false, "not a uuid");
  });

  test("hasPaidBackerBoost and getBackerPaidBoost: own paid boost on the pair only", async () => {
    const subject = { profileId: ids.ann, boostId: kept.annBoost, podcastId: ids.show, nomineeProfileId: ids.nominee };
    assert.equal(await hasPaidBackerBoost(t.db, subject), true);
    assert.equal(await hasPaidBackerBoost(t.db, { ...subject, profileId: ids.bob }), false);
    assert.equal(await hasPaidBackerBoost(t.db, { ...subject, podcastId: ids.other }), false);
    assert.equal(await hasPaidBackerBoost(t.db, { ...subject, profileId: ids.cy, boostId: kept.cyPending }), false, "pending");
    assert.equal(await hasPaidBackerBoost(t.db, { ...subject, boostId: "nope" }), false);
    assert.deepEqual(await getBackerPaidBoost(t.db, subject), { amount_cents: 700, booster_name: "Ann B." });
    assert.deepEqual(await getBackerPaidBoost(t.db, { ...subject, nomineeProfileId: null }), { amount_cents: 700, booster_name: "Ann B." }, "nominee unknown");
    assert.equal(await getBackerPaidBoost(t.db, { ...subject, nomineeProfileId: ids.nominee2 }), null);
    assert.equal(await getBackerPaidBoost(t.db, { ...subject, profileId: ids.cy, boostId: kept.cyPending }), null);
  });

  test("getBoostStatus: by id within the show; refusals as AppError", async () => {
    assert.deepEqual(await getBoostStatus(t.db, { podcastId: ids.show, boostId: kept.cyPending }), { status: "pending", amount_cents: 999 });
    assert.deepEqual(await getBoostStatus(t.db, { podcastId: ids.show, boostId: kept.annBoost }), { status: "paid", amount_cents: 700 });
    const code = (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (isAppError(e) ? e.code : "other"));
    assert.equal(await code(getBoostStatus(t.db, { podcastId: ids.other, boostId: kept.annBoost })), "boost_not_found");
    assert.equal(await code(getBoostStatus(t.db, { podcastId: ids.show, boostId: "nope" })), "invalid_input");
  });

  test("listPaidBoosts: the profile's paid boosts, newest first", async () => {
    const rows = await listPaidBoosts(t.db, { profileId: ids.ann });
    assert.deepEqual(rows.map((r) => r.amount_cents), [300, 100, 100, 700]);
    assert.deepEqual(new Set(rows.map((r) => r.podcast_id)), new Set([ids.show, ids.other, ids.off]));
    assert.equal(rows.length, 4);
    assert.ok(rows.every((r, i) => i === 0 || String(rows[i - 1].paid_at) >= String(r.paid_at)), "newest first");
    assert.deepEqual(await listPaidBoosts(t.db, { profileId: ids.cy }), [], "a pending boost is not paid");
  });
});

describe("listPledgeCommunications (the old PostgREST reads)", () => {
  const comm = (over: Record<string, unknown>) =>
    t.insert("podcast_pledge_communications", {
      pledge_id: kept.annPledge,
      kind: "pledge_affirmed",
      idempotency_key: `k-${randomUUID()}`,
      template_key: "t",
      template_version: "1",
      subject: "Your pledge is recorded",
      body_html: "<p>secret body</p>",
      body_text: "secret body",
      render_snapshot: {},
      content_hash: "h",
      recipient_email: "ann@x.test",
      ...over,
    });

  test("the backer's own receipts, newest first, summary columns only; anyone else's or a missing pledge is pledge_not_yours", async () => {
    await comm({ status: "accepted", attempts: 1, accepted_at: daysFromNow(-3), created_at: daysFromNow(-3) });
    await comm({ kind: "pledge_revoked", status: "suppressed", recipient_email: null, suppression_reason: "no_address", created_at: daysFromNow(-1) });
    const { communications } = await listPledgeCommunications(t.db, { profileId: ids.ann, pledgeId: kept.annPledge });
    assert.deepEqual(communications.map((c) => [c.kind, c.status, c.suppression_reason]), [["pledge_revoked", "suppressed", "no_address"], ["pledge_affirmed", "accepted", null]]);
    assert.deepEqual(Object.keys(communications[0]).sort(), ["accepted_at", "attempts", "created_at", "id", "kind", "status", "subject", "suppression_reason"]);
    assert.ok(communications[1].accepted_at && communications[1].created_at);
    assert.ok(!JSON.stringify(communications).includes("secret body"));
    const refusal = (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (isAppError(e) ? e.code : "other"));
    assert.equal(await refusal(listPledgeCommunications(t.db, { profileId: ids.bob, pledgeId: kept.annPledge })), "pledge_not_yours");
    assert.equal(await refusal(listPledgeCommunications(t.db, { profileId: ids.ann, pledgeId: randomUUID() })), "pledge_not_yours");
    assert.deepEqual(await listPledgeCommunications(t.db, { profileId: ids.fay, pledgeId: kept.fayDraft }), { communications: [] });
  });
});
