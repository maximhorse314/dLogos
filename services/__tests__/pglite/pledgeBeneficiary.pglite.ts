// Who a nomination's pledges go to (`services/pledges/beneficiaryReads.ts` `resolveBeneficiaries`),
// against real SQL. Moved from the fake-client suite in lib/pledging/__tests__/beneficiary.test.ts
// when the resolution moved to Drizzle. `npm run test:pglite`.
//
// Every call runs both the one-statement read and the frozen 7-statement one (`_oracle/beneficiary.ts`)
// and asserts the same answer (or the same refusal); after each test the slug entry point is compared
// the same way, with pledging off and on, for the pair and for an unknown nominee.
import { afterEach, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPledgeTestDb, type PledgeTestDb } from "./_pledgeDb";
import * as current from "@/services/pledges/beneficiaryReads";
import * as oracle from "./_oracle/beneficiary";
import { assignBeneficiary } from "@/services/pledges/beneficiaryAdmin";
import { pickBeneficiary } from "@/lib/pledging/beneficiary";
import { ERRORS } from "@/lib/errors/registry";

let t: PledgeTestDb;
let podcastId: string;
let nomineeId: string;
let podcastSlug: string;
let nomineeSlug: string;

/** Both implementations; the same rows, or the same refusal. */
async function resolveBeneficiaries(db: PledgeTestDb["db"], p: string, n: string | null) {
  const [now, then] = await Promise.allSettled([current.resolveBeneficiaries(db, p, n), oracle.resolveBeneficiaries(db, p, n)]);
  if (now.status === "fulfilled" && then.status === "fulfilled") {
    assert.deepEqual(now.value, then.value, "one statement = the old reads");
    return now.value;
  }
  assert.equal(now.status, then.status, "both answer, or both refuse");
  const [a, b] = [now, then].map((r) => (r as PromiseRejectedResult).reason as { code?: string; message?: string });
  assert.deepEqual([a.code, a.message], [b.code, b.message]);
  throw a;
}

before(async () => {
  t = await createPledgeTestDb([]);
});

beforeEach(async () => {
  podcastSlug = `show-${randomUUID()}`;
  nomineeSlug = `nom-${randomUUID()}`;
  podcastId = await t.insert("podcasts", { name: "Show", slug: podcastSlug });
  nomineeId = await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: nomineeSlug });
  await t.pg.query("delete from app_configs where key = 'pledge_default_organization_id'");
});

afterEach(async () => {
  for (const on of [false, true]) {
    await t.pg.query("delete from app_configs where key = 'pledge_enabled_by_default'");
    if (on) await t.pg.query("insert into app_configs (key, value) values ('pledge_enabled_by_default', 'true')");
    for (const pair of [{ podcastSlug, nomineeSlug }, { podcastSlug, nomineeSlug: "no-such-nominee" }, { podcastSlug: "no-such-show", nomineeSlug }]) {
      const [now, then] = await Promise.all([current.findBeneficiariesBySlug(t.db, pair), oracle.findBeneficiariesBySlug(t.db, pair)]);
      assert.deepEqual(now, then, `by slugs, pledging ${on ? "on" : "off"}: ${JSON.stringify(pair)}`);
      if (on && pair.podcastSlug === podcastSlug) assert.ok(now === null || now.length > 0);
    }
  }
  await t.pg.query("delete from app_configs where key = 'pledge_enabled_by_default'");
});

const org = (over: Record<string, unknown> = {}) =>
  t.insert("verified_organizations", { name: `Org ${randomUUID()}`, website_url: "https://x.org", display_description: "d", ein: randomUUID().slice(0, 10), is_501c3_verified: true, ...over });

const assign = (organizationId: string, over: Record<string, unknown> = {}) =>
  t.insert("nomination_beneficiaries", { podcast_id: podcastId, nominee_profile_id: nomineeId, organization_id: organizationId, organization_name_snapshot: "Snapshot", ...over });

async function refusal(promise: Promise<unknown>) {
  // The registry answers it 404 (lib/errors/pledging.ts).
  await assert.rejects(promise, (error: { code?: string }) => error.code === "pledge_no_beneficiary" && ERRORS.pledge_no_beneficiary.status === 404);
}

describe("the tiers", () => {
  test("the nominee's own assignment", async () => {
    const o = await org();
    const id = await assign(o, { organization_ein_snapshot: "99-1" });
    const [b] = await resolveBeneficiaries(t.db, podcastId, nomineeId);
    assert.deepEqual([b.assignment_id, b.source, b.is_podcast_default, b.set_by_role, b.organization.id], [id, "nomination", false, "admin", o]);
  });

  test("falls back to the show's default, and says so", async () => {
    const o = await org();
    const id = await assign(o, { nominee_profile_id: null, set_by_role: "podcaster" });
    const [b] = await resolveBeneficiaries(t.db, podcastId, nomineeId);
    assert.deepEqual([b.assignment_id, b.source, b.is_podcast_default, b.set_by_role, b.chosen_by], [id, "podcast_default", true, "podcaster", "show"]);
  });

  test("prefers the nominee's assignment over the show default", async () => {
    const mine = await assign(await org());
    await assign(await org(), { nominee_profile_id: null });
    assert.equal((await resolveBeneficiaries(t.db, podcastId, nomineeId))[0].assignment_id, mine);
  });

  test("a show-level pledge (no nominee) reads only the show's tier", async () => {
    await assign(await org());
    const show = await assign(await org(), { nominee_profile_id: null });
    const set = await resolveBeneficiaries(t.db, podcastId, null);
    assert.deepEqual(set.map((b) => [b.assignment_id, b.source]), [[show, "nomination"]]);
  });

  test("nothing configured refuses pledge_no_beneficiary (404)", async () => {
    await refusal(resolveBeneficiaries(t.db, podcastId, nomineeId));
  });

  test("eligibility needs BOTH is_active and is_501c3_verified", async () => {
    await assign(await org({ is_active: false }));
    await refusal(resolveBeneficiaries(t.db, podcastId, nomineeId));
    await t.pg.query("delete from nomination_beneficiaries where podcast_id = $1", [podcastId]);
    await assign(await org({ is_501c3_verified: false }));
    await refusal(resolveBeneficiaries(t.db, podcastId, nomineeId));
  });
});

describe("by slugs, behind the pledging switch", () => {
  test("the nomination's own switch over the show's over the global default", async () => {
    await assign(await org());
    const bySlugs = () => current.findBeneficiariesBySlug(t.db, { podcastSlug, nomineeSlug });
    assert.equal(await bySlugs(), null, "off by default");
    await t.pg.query("update podcasts set page_config = $2::jsonb where id = $1", [podcastId, JSON.stringify({ pledge_enabled: true })]);
    assert.equal((await bySlugs())?.length, 1, "the show's switch");
    await t.pg.query("insert into podcast_nomination_metadata (podcast_id, nominee_profile_id, pledge_enabled) values ($1, $2, false)", [podcastId, nomineeId]);
    assert.equal(await bySlugs(), null, "the nomination's own override");
    const [then] = await Promise.all([oracle.findBeneficiariesBySlug(t.db, { podcastSlug, nomineeSlug })]);
    assert.equal(then, null);
  });
});

describe("snapshots", () => {
  test("the assignment's frozen snapshot over the live row", async () => {
    await assign(await org({ name: `Renamed ${randomUUID()}` }), { organization_name_snapshot: "Frozen Name", organization_ein_snapshot: "11-1" });
    const [b] = await resolveBeneficiaries(t.db, podcastId, nomineeId);
    assert.deepEqual([b.organization_name_snapshot, b.organization_ein_snapshot], ["Frozen Name", "11-1"]);
  });

  test("the live EIN when the assignment has none; an unknown EIN is null, never empty", async () => {
    await assign(await org({ ein: "22-2" }));
    assert.equal((await resolveBeneficiaries(t.db, podcastId, nomineeId))[0].organization_ein_snapshot, "22-2");
    await t.pg.query("delete from nomination_beneficiaries where podcast_id = $1", [podcastId]);
    await assign(await org({ ein: null }));
    assert.equal((await resolveBeneficiaries(t.db, podcastId, nomineeId))[0].organization_ein_snapshot, null);
  });
});

describe("several beneficiaries", () => {
  test("every one in position order with its chosen-by; an ineligible one skipped; all ineligible refuses", async () => {
    const a = await org();
    const b = await org();
    const c = await org();
    await assign(c, { position: 3, chosen_by: "fans" });
    await assign(a, { position: 1, chosen_by: "speaker" });
    await assign(b, { position: 2 });
    const set = await resolveBeneficiaries(t.db, podcastId, nomineeId);
    assert.deepEqual(set.map((x) => [x.organization.id, x.position, x.chosen_by]), [[a, 1, "speaker"], [b, 2, "dlogos"], [c, 3, "fans"]]);
    assert.equal(pickBeneficiary(set).organization.id, a);
    assert.equal(pickBeneficiary(set, b).organization.id, b);
    assert.throws(() => pickBeneficiary(set, randomUUID()), (e: { code?: string }) => e.code === "pledge_beneficiary_not_offered");

    await t.pg.query("update verified_organizations set is_active = false where id = $1", [b]);
    assert.deepEqual((await resolveBeneficiaries(t.db, podcastId, nomineeId)).map((x) => x.organization.id), [a, c]);
    await t.pg.query("update verified_organizations set is_active = false where id = any($1)", [[a, c]]);
    await refusal(resolveBeneficiaries(t.db, podcastId, nomineeId));
  });
});

describe("the global default (last tier)", () => {
  const configure = (value: string) => t.pg.query("insert into app_configs (key, value) values ('pledge_default_organization_id', $1)", [value]);

  test("answers when neither assignment tier has a row: no assignment id, an admin's choice", async () => {
    const o = await org({ ein: "82-3" });
    await configure(` ${o}\n`);
    const [b] = await resolveBeneficiaries(t.db, podcastId, nomineeId);
    assert.deepEqual([b.assignment_id, b.source, b.set_by_role, b.chosen_by, b.position, b.organization_ein_snapshot], [null, "global_default", "admin", "dlogos", 1, "82-3"]);
    assert.equal((await resolveBeneficiaries(t.db, podcastId, null))[0].source, "global_default");
  });

  test("is consulted only after both assignment tiers are empty, and never rescues an ineligible assignment", async () => {
    await configure(await org());
    const own = await assign(await org());
    assert.equal((await resolveBeneficiaries(t.db, podcastId, nomineeId))[0].assignment_id, own);
    await t.pg.query("update verified_organizations set is_active = false where id = (select organization_id from nomination_beneficiaries where id = $1)", [own]);
    await refusal(resolveBeneficiaries(t.db, podcastId, nomineeId));
  });

  test("an ineligible, unknown or malformed default is no default", async () => {
    await configure(await org({ is_501c3_verified: false }));
    await refusal(resolveBeneficiaries(t.db, podcastId, nomineeId));
    await t.pg.query("update app_configs set value = $1 where key = 'pledge_default_organization_id'", [randomUUID()]);
    await refusal(resolveBeneficiaries(t.db, podcastId, nomineeId));
    await t.pg.query("update app_configs set value = 'not-a-uuid' where key = 'pledge_default_organization_id'");
    await refusal(resolveBeneficiaries(t.db, podcastId, nomineeId));
  });
});

describe("the admin write", () => {
  test("assigns, then updates, the slot, answering the organization for the caller's every.org fill", async () => {
    const o = await org({ image_url: null });
    const body = { podcast_id: podcastId, nominee_profile_id: nomineeId, organization_id: o };
    const first = await assignBeneficiary(t.db, { body, adminProfileId: null });
    assert.deepEqual([first.created, first.assignment.organization_id, first.organization.id, first.organization.image_url], [true, o, o, null]);
    const again = await assignBeneficiary(t.db, { body: { ...body, chosen_by: "show" }, adminProfileId: null });
    assert.deepEqual([again.created, again.assignment.id, again.organization.id], [false, first.assignment.id, o]);
  });
});
