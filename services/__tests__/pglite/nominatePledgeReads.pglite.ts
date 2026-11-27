// The nominate flow's pledge facts on rows (PGlite): what a Rally share card may claim about a
// pledge (`services/pledges/backingFacts.ts`, read from the ROW, never the URL), whether a
// nomination takes pledges by its slugs (`services/pledges/switchReads.ts`) and the pledge offer's
// facts for many pairs in one statement (`findPledgeOfferFactsBySlugs`) and inside the boards' own
// statements (`pledgeOfferPairColumn`). `npm run test:pglite`.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPledgeTestDb, daysFromNow, pledgeRow, type PledgeTestDb } from "./_pledgeDb";
import { getBackerPledgeFact, getStandingPublicPledgeFact } from "@/services/pledges/backingFacts";
import { isNominationPledgeEnabledBySlug, readPledgeAmounts } from "@/services/pledges/switchReads";
import { findBeneficiariesBySlug, findPledgeOfferFactsBySlugs } from "@/services/pledges/beneficiaryReads";
import { getPodcastBoard } from "@/services/podcasts/page";
import { getSpeakerBoard } from "@/services/profiles/page";
import { oneOffer } from "./_offerOracle";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
});

async function pair(pageConfig: Record<string, unknown> = { pledge_enabled: true }) {
  const tag = randomUUID().slice(0, 8);
  const podcastSlug = `show-${tag}`;
  const nomineeSlug = `guest-${tag}`;
  const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: podcastSlug, page_config: pageConfig });
  const nomineeId = await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: nomineeSlug, first_name: "Guest", profile_type: "reserved" });
  const backerId = await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `fan-${tag}`, first_name: "Fan", profile_type: "user", image_url: "https://img.test/fan.png" });
  return { tag, podcastId, podcastSlug, nomineeId, nomineeSlug, backerId };
}

type Pair = Awaited<ReturnType<typeof pair>>;

const pledge = (p: Pair, over: Record<string, unknown> = {}) =>
  t.insert(
    "podcast_pledges",
    pledgeRow(p.podcastId, {
      nominee_profile_id: p.nomineeId,
      backer_id: p.backerId,
      total_amount_cents: 2_500,
      fee_cents: 125,
      recipient_organization_name_snapshot: "Against Malaria Foundation",
      customer_name: "Sarah Kim",
      ...over,
    }),
  );

describe("getBackerPledgeFact (the ?pl= card after paying)", () => {
  test("names the cause from the row's snapshot and the backer as 'First L.' with their photo", async () => {
    const p = await pair();
    const id = await pledge(p);
    const fact = await getBackerPledgeFact(t.db, { pledgeId: id, backerId: p.backerId, podcastId: p.podcastId, nomineeProfileId: p.nomineeId });
    assert.deepEqual(fact, {
      amountCents: 2_500,
      organizationName: "Against Malaria Foundation",
      organizationLogoUrl: null,
      backerName: "Sarah K.",
      backerImageUrl: "https://img.test/fan.png",
    });
  });

  test("a private pledge still shows to its backer, unnamed and without a photo", async () => {
    const p = await pair();
    const id = await pledge(p, { is_public: false });
    const fact = await getBackerPledgeFact(t.db, { pledgeId: id, backerId: p.backerId, podcastId: p.podcastId, nomineeProfileId: p.nomineeId });
    assert.equal(fact?.amountCents, 2_500);
    assert.equal(fact?.backerName, null);
    assert.equal(fact?.backerImageUrl, null);
  });

  test("the cause's logo comes from its organization row", async () => {
    const p = await pair();
    const orgId = await t.insert("verified_organizations", {
      name: `Cause ${p.tag}`,
      website_url: "https://example.org",
      display_description: "d",
      ein: p.tag,
      is_501c3_verified: true,
      image_url: "https://img.test/logo.png",
    });
    const id = await pledge(p, { recipient_organization_id: orgId });
    const fact = await getBackerPledgeFact(t.db, { pledgeId: id, backerId: p.backerId, podcastId: p.podcastId, nomineeProfileId: p.nomineeId });
    assert.ok(fact?.organizationLogoUrl, "a logo url for an organization with an image");
  });

  test("another fan's pledge, another pair's, or a pledge that is not confirmed claims nothing", async () => {
    const p = await pair();
    const other = await pair();
    const id = await pledge(p);
    const draft = await pledge(p, { status: "pending", conditional_status: "none" });
    assert.equal(await getBackerPledgeFact(t.db, { pledgeId: id, backerId: other.backerId, podcastId: p.podcastId, nomineeProfileId: p.nomineeId }), null);
    assert.equal(await getBackerPledgeFact(t.db, { pledgeId: id, backerId: p.backerId, podcastId: other.podcastId, nomineeProfileId: p.nomineeId }), null);
    assert.equal(await getBackerPledgeFact(t.db, { pledgeId: draft, backerId: p.backerId, podcastId: p.podcastId, nomineeProfileId: p.nomineeId }), null);
  });
});

describe("getStandingPublicPledgeFact (the deck opened without a pledge id)", () => {
  test("finds the viewer's standing public pledge on the pair, past an older revoked one", async () => {
    // One standing pledge per backer per nomination (the active-slot index), so "newest" only ever
    // picks between a standing pledge and settled ones the predicate already drops.
    const p = await pair();
    await pledge(p, { total_amount_cents: 1_000, fee_cents: 50, conditional_status: "canceled", created_at: daysFromNow(-3) });
    await pledge(p, { total_amount_cents: 500, fee_cents: 25, created_at: daysFromNow(-1) });
    const fact = await getStandingPublicPledgeFact(t.db, { backerId: p.backerId, podcastId: p.podcastId, nomineeProfileId: p.nomineeId });
    assert.equal(fact?.amountCents, 500);
    assert.equal(fact?.backerName, "Sarah K.");
  });

  test("a revoked, expired, refunded or private pledge does not come back as a card", async () => {
    const p = await pair();
    await pledge(p, { conditional_status: "canceled" });
    await pledge(p, { conditional_status: "expired" });
    await pledge(p, { status: "refunded", conditional_status: "refunded" });
    await pledge(p, { is_public: false });
    assert.equal(await getStandingPublicPledgeFact(t.db, { backerId: p.backerId, podcastId: p.podcastId, nomineeProfileId: p.nomineeId }), null);
  });

  test("every standing conditional state counts", async () => {
    for (const state of ["active", "scheduled_for_charge", "charging", "charged", "failed"]) {
      const p = await pair();
      await pledge(p, { conditional_status: state });
      const fact = await getStandingPublicPledgeFact(t.db, { backerId: p.backerId, podcastId: p.podcastId, nomineeProfileId: p.nomineeId });
      assert.equal(fact?.amountCents, 2_500, state);
    }
  });
});

describe("isNominationPledgeEnabledBySlug", () => {
  async function setDefault(on: boolean | null) {
    await t.pg.query("delete from app_configs where key = 'pledge_enabled_by_default'");
    if (on !== null) await t.pg.query("insert into app_configs (key, value) values ('pledge_enabled_by_default', $1)", [String(on)]);
  }
  const override = (p: Pair, value: boolean | null) =>
    t.insert("podcast_nomination_metadata", { podcast_id: p.podcastId, nominee_profile_id: p.nomineeId, pledge_enabled: value });
  const enabled = (p: Pair) => isNominationPledgeEnabledBySlug(t.db, { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug });

  test("the nomination's own switch overrides the show's, both ways", async () => {
    await setDefault(null);
    const off = await pair({ pledge_enabled: true });
    await override(off, false);
    assert.equal(await enabled(off), false);
    const on = await pair({ pledge_enabled: false });
    await override(on, true);
    assert.equal(await enabled(on), true);
  });

  test("with no override the show's switch decides, and a show without one follows the global default", async () => {
    await setDefault(null);
    assert.equal(await enabled(await pair({ pledge_enabled: true })), true);
    assert.equal(await enabled(await pair({ pledge_enabled: false })), false);
    const unset = await pair({});
    assert.equal(await enabled(unset), false);
    await setDefault(true);
    assert.equal(await enabled(unset), true);
    assert.equal(await enabled(await pair({ pledge_enabled: false })), false, "a show switched off stays off under the default");
    await setDefault(null);
  });

  test("an unknown slug takes no pledges", async () => {
    const p = await pair();
    assert.equal(await isNominationPledgeEnabledBySlug(t.db, { podcastSlug: p.podcastSlug, nomineeSlug: "nobody-here" }), false);
    assert.equal(await isNominationPledgeEnabledBySlug(t.db, { podcastSlug: "no-show", nomineeSlug: p.nomineeSlug }), false);
  });
});

describe("readPledgeAmounts", () => {
  test("a show's configured ladder, numbers only; null when it set none", async () => {
    const set = await pair({ pledge_amounts: [500, "x", 2_500] });
    assert.deepEqual(await readPledgeAmounts(t.db, set.podcastId), [500, 2_500]);
    assert.equal(await readPledgeAmounts(t.db, (await pair({})).podcastId), null);
  });
});

describe("findPledgeOfferFactsBySlugs (the links into the flow, one statement for a list)", () => {
  const org = () =>
    t.insert("verified_organizations", { name: `Org ${randomUUID()}`, website_url: "https://x.org", display_description: "d", ein: randomUUID().slice(0, 10), is_501c3_verified: true });
  const assign = async (p: Pair) =>
    t.insert("nomination_beneficiaries", { podcast_id: p.podcastId, nominee_profile_id: p.nomineeId, organization_id: await org(), organization_name_snapshot: "Snapshot" });

  test("answers each pair as the one-pair reads do, in the order asked", async () => {
    const withCause = await pair({ pledge_enabled: true });
    await assign(withCause);
    const switchedOff = await pair({ pledge_enabled: false });
    await assign(switchedOff);
    const noOwnCause = await pair({ pledge_enabled: true });
    const pairs = [
      { podcastSlug: withCause.podcastSlug, nomineeSlug: withCause.nomineeSlug },
      { podcastSlug: switchedOff.podcastSlug, nomineeSlug: switchedOff.nomineeSlug },
      { podcastSlug: noOwnCause.podcastSlug, nomineeSlug: noOwnCause.nomineeSlug },
      { podcastSlug: withCause.podcastSlug, nomineeSlug: "nobody-here" },
      { podcastSlug: "no-show", nomineeSlug: withCause.nomineeSlug },
    ];
    const facts = await findPledgeOfferFactsBySlugs(t.db, pairs);
    assert.equal(facts.length, pairs.length);
    for (let i = 0; i < pairs.length; i++) {
      const one = pairs[i];
      const beneficiaries = await findBeneficiariesBySlug(t.db, one);
      assert.deepEqual(
        facts[i],
        { pledgeEnabled: await isNominationPledgeEnabledBySlug(t.db, one), hasBeneficiary: (beneficiaries?.length ?? 0) > 0 },
        `pair ${i}: ${JSON.stringify(one)}`,
      );
    }
    assert.deepEqual(facts[0], { pledgeEnabled: true, hasBeneficiary: true });
    assert.equal(facts[1].pledgeEnabled, false);
    assert.equal(facts[3].pledgeEnabled, false, "an unknown nominee slug takes no pledges");
  });

  test("no pairs, no statement", async () => {
    assert.deepEqual(await findPledgeOfferFactsBySlugs(t.db, []), []);
  });
});

describe("the offer inside a page's own statement (the podcast and profile boards)", () => {
  const org = () =>
    t.insert("verified_organizations", { name: `Org ${randomUUID()}`, website_url: "https://x.org", display_description: "d", ein: randomUUID().slice(0, 10), is_501c3_verified: true });
  const sign = (podcastId: string, nomineeId: string) =>
    t.insert("nomination_signatures", { podcast_id: podcastId, nominee_profile_id: nomineeId, first_name: "Fan", last_name: "User", email: `sig-${randomUUID()}@x.test`, invite_code: randomUUID().slice(0, 8) });

  test("each row's offer input is the one-pair reads' answer, with the saving switch", async () => {
    await t.rows("insert into app_configs (key, value) values ('pledge_saving_enabled', 'true') on conflict (key) do update set value = excluded.value");
    const a = await pair({ pledge_enabled: true });
    await t.insert("nomination_beneficiaries", { podcast_id: a.podcastId, nominee_profile_id: a.nomineeId, organization_id: await org(), organization_name_snapshot: "Snapshot" });
    const otherSlug = `guest2-${a.tag}`;
    const other = await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: otherSlug, first_name: "Other", profile_type: "reserved" });
    const offSlug = `show-off-${a.tag}`;
    const off = await t.insert("podcasts", { name: `Off ${a.tag}`, slug: offSlug, page_config: { pledge_enabled: false } });
    await sign(a.podcastId, a.nomineeId);
    await sign(a.podcastId, other);
    await sign(off, a.nomineeId);

    const board = await getPodcastBoard(t.db, { podcastSlug: a.podcastSlug, limit: 12, extras: false });
    assert.equal(board.rows.length, 2);
    for (const row of board.rows) {
      assert.deepEqual(row.pledgeOffer, await oneOffer(t.db, { podcastSlug: a.podcastSlug, nomineeSlug: row.nominee.slug ?? "" }), `podcast board: ${row.nominee.slug}`);
    }
    assert.deepEqual(board.rows.find((r) => r.nominee.id === a.nomineeId)?.pledgeOffer, { pledgeEnabled: true, hasBeneficiary: true, savingEnabled: true });

    const speaker = await getSpeakerBoard(t.db, { slug: a.nomineeSlug, limit: 12, signatures: 0 });
    assert.deepEqual(Object.keys(speaker.offers).sort(), [a.podcastId, off].sort());
    assert.deepEqual(speaker.offers[a.podcastId], await oneOffer(t.db, { podcastSlug: a.podcastSlug, nomineeSlug: a.nomineeSlug }), "profile board: the show with a cause");
    assert.deepEqual(speaker.offers[off], await oneOffer(t.db, { podcastSlug: offSlug, nomineeSlug: a.nomineeSlug }), "profile board: the show switched off");
    assert.equal(speaker.offers[off].pledgeEnabled, false);
  });
});
