// The builders and the one-statement bundles return the bytes the reads before them returned
// (`_oracle/`, frozen on 2026-10-20): every demo pair, through demo mode's PGlite driver and through
// the live client (node-postgres over the wire, `_wire.ts`), so both drivers' value parsing is pinned.
// `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { listEmbeddedMedia, listVoicesPage, type EmbeddedListQuery } from "@/services/media";
import { listTopicsWithStats, readTopicsPage, type TopicsWithStatsQuery } from "@/services/topics";
import { listCatalysts } from "@/services/catalysts";
import { getNominationPageContent, getNominationPageCore, getNominationPageDiscovery, getNominationPageEntity, getNominationSectionPages, getNominationPageSections, listNominationUpdates, listSupporterPages, type NominationPageCoreBundle } from "@/services/nominations";
import { getBoostedProfileIds } from "@/services/boosts";
import { findBeneficiariesBySlug, getPledgedProfileIds, getPublicPledgeStats } from "@/services/pledges";
import { resolvePage } from "@/services/shareCards/resolve";
import { findBeneficiariesBySlug as oldBeneficiariesBySlug } from "./_oracle/beneficiary";
import { resolveNominationPage as oldNominationPage } from "./_oracle/sharePage";
import { SECTION_VISIBILITY_DEFAULTS } from "@/lib/nomination/sections";
import { listCatalysts as oldListCatalysts } from "./_oracle/catalysts";
import { getNominationPageCore as oldCore } from "./_oracle/core";
import { getNominationPageDiscovery as oldDiscovery } from "./_oracle/discovery";
import { getNominationPageSections as oldSections, listSupporterPages as oldSupporterPages } from "./_oracle/sections";
import type { FrozenPledgeReads } from "./_oracle/types";
import { listNominationUpdates as oldUpdates } from "./_oracle/updates";
import { listEmbeddedMedia as oldListEmbeddedMedia } from "./_oracle/embedded";
import { listTopicsWithStats as oldListTopicsWithStats } from "./_oracle/topics";
import { serveOverTcp } from "./_wire";

type Pair = { podcastId: string; nomineeProfileId: string; podcastSlug: string; nomineeSlug: string };

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let pairs: Pair[] = [];

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  const rows = await demo.execute(sql`
    select distinct s.podcast_id, s.nominee_profile_id, p.slug as podcast_slug, n.slug as nominee_slug
    from nomination_signatures s join podcasts p on p.id = s.podcast_id join profiles n on n.id = s.nominee_profile_id
    where n.slug is not null order by 1, 2`);
  pairs = (rows as unknown as { rows: Record<string, string>[] }).rows.map((r) => ({
    podcastId: r.podcast_id,
    nomineeProfileId: r.nominee_profile_id,
    podcastSlug: r.podcast_slug,
    nomineeSlug: r.nominee_slug,
  }));
  assert.ok(pairs.length > 5, "the demo has pairs to compare");
  await seedWhatTheDemoLacks(demo, pairs[0]);
});

/**
 * The demo fixtures have no share templates, sponsors, updates, videos, rallies, submitted embeds,
 * topic categories, and no signer whose boost or named pledge shows on a pair that takes them; this
 * process's own copy of the demo database gets some, so every shape is compared on real rows.
 */
async function seedWhatTheDemoLacks(db: Db, p: Pair) {
  const run = (q: ReturnType<typeof sql>) => db.execute(q);
  const [signer] = ((await run(sql`select signer_id from nomination_signatures where podcast_id = ${p.podcastId} and nominee_profile_id = ${p.nomineeProfileId} and signer_id is not null and is_public order by created_at desc limit 1`)) as unknown as { rows: { signer_id: string }[] }).rows;
  const [privateSig] = ((await run(sql`select id from nomination_signatures where podcast_id = ${p.podcastId} and nominee_profile_id = ${p.nomineeProfileId} and is_public is not true limit 1`)) as unknown as { rows: { id: string }[] }).rows;
  const [publicSig] = ((await run(sql`select id from nomination_signatures where podcast_id = ${p.podcastId} and nominee_profile_id = ${p.nomineeProfileId} and signer_id = ${signer.signer_id} limit 1`)) as unknown as { rows: { id: string }[] }).rows;
  await run(sql`update nomination_signatures set is_featured = true where id in (${publicSig.id}, ${privateSig?.id ?? publicSig.id})`);
  await run(sql`insert into custom_share_templates (entity_type, podcast_id, profile_id, slot, image_url, width, height, carousel_position) values
    ('nomination', ${p.podcastId}, ${p.nomineeProfileId}, 2, 'https://img.test/b.png', 1200, 630, null),
    ('nomination', ${p.podcastId}, ${p.nomineeProfileId}, 1, 'https://img.test/a.png', 1080, 1080, 1)`);
  await run(sql`insert into nomination_sponsors (podcast_id, x_handle, name, nominee_profile_id, sort_order, metadata, logo_url) values
    (${p.podcastId}, '@s', 'Second', ${p.nomineeProfileId}, 2, '{"tier":"gold","n":1.5}', null),
    (${p.podcastId}, '@s', 'First', ${p.nomineeProfileId}, 1, '{}', 'https://img.test/l.png')`);
  await run(sql`insert into nomination_updates (podcast_id, nominee_profile_id, title, content, created_at) values
    (${p.podcastId}, ${p.nomineeProfileId}, null, 'An update', now() - interval '2 days'),
    (${p.podcastId}, ${p.nomineeProfileId}, 'Titled', 'Another', '2026-10-01 10:00:00.123456+00')`);
  await run(sql`insert into nomination_videos (podcast_id, x_handle, nominee_profile_id, signature_id, media_type, status, moderation_status, is_featured, mux_playback_id, duration_seconds) values
    (${p.podcastId}, '@n', ${p.nomineeProfileId}, ${publicSig.id}, 'video', 'ready', 'approved', true, 'play1', 31),
    (${p.podcastId}, '@n', ${p.nomineeProfileId}, ${privateSig?.id ?? null}, 'audio', 'ready', 'approved', false, 'play2', 12),
    (${p.podcastId}, '@n', ${p.nomineeProfileId}, null, 'video', 'processing', 'approved', false, null, null)`);
  await run(sql`insert into nomination_catalyst_rallies (catalyst_id, dedupe_key) select id, md5(id::text || n) from nomination_catalysts, generate_series(1, 3) n where podcast_id = (select podcast_id from nomination_catalysts limit 1)`);
  await run(sql`insert into podcast_embedded_media (podcast_id, nominee_profile_id, asset_url, asset_type, status, show_on_nomination, show_on_podcast, "order", creator_id, created_at) values
    (${p.podcastId}, ${p.nomineeProfileId}, 'https://x.com/a/status/9', 'media', 'approved', true, true, 0, ${signer.signer_id}, '2026-10-02 10:00:00.987654+00'),
    (${p.podcastId}, ${p.nomineeProfileId}, 'https://example.com/read', 'link', 'approved', true, false, 0, ${signer.signer_id}, now()),
    (${p.podcastId}, ${p.nomineeProfileId}, 'https://example.com/pending', 'link', 'pending', true, false, 1, null, now())`);
  await run(sql`update topics set categories = array['ai', '', 'energy'], tags = array['x'] where id = (select id from topics where podcast_id = ${p.podcastId} limit 1)`);
  await run(sql`insert into nomination_boosts (podcast_id, nominee_profile_id, profile_id, amount_cents, status) values (${p.podcastId}, ${p.nomineeProfileId}, ${signer.signer_id}, 500, 'paid'), (${p.podcastId}, ${p.nomineeProfileId}, ${signer.signer_id}, 250, 'paid')`);
  // Pledging on for every pair with a named pledge by one of its signers (their flags then show).
  await run(sql`update podcast_nomination_metadata set pledge_enabled = true where (podcast_id, nominee_profile_id) in (select podcast_id, nominee_profile_id from podcast_pledges)`);
  await run(sql`insert into podcast_nomination_metadata (podcast_id, nominee_profile_id, pledge_enabled, page_config)
    select distinct pp.podcast_id, pp.nominee_profile_id, true, '{"sections":[{"id":"stats","visible":true}]}'::jsonb from podcast_pledges pp
    where pp.nominee_profile_id is not null and not exists (select 1 from podcast_nomination_metadata m where m.podcast_id = pp.podcast_id and m.nominee_profile_id = pp.nominee_profile_id)`);
}

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

const drivers = () => [
  ["pglite", demo],
  ["wire", live],
] as const;

/** The same bytes, or the first difference. */
function same(label: string, actual: unknown, expected: unknown) {
  const bytes = JSON.stringify(expected);
  assert.equal(JSON.stringify(actual), bytes, label);
  seen.push(bytes);
}

/** Every one of these was compared on real rows (a substring of the expected JSON seen at least once). */
function covered(test: string, needles: string[]) {
  for (const needle of needles) assert.ok(seen.some((json) => json.includes(needle)), `${test}: no comparison carried ${needle}`);
}
const seen: string[] = [];

test("embedded media: the builder's runner returns the old list on every subject, kind, status set and limit", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const queries: EmbeddedListQuery[] = [
        { surface: "nomination", podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId, assetTypes: ["media"], limit: 6 },
        { surface: "nomination", podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId, assetTypes: ["link"], limit: 6 },
        { surface: "nomination", podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId, assetTypes: ["media", "link"], statuses: ["pending", "approved", "rejected"] },
        { surface: "podcast", podcastId: p.podcastId, nomineeProfileId: null, assetTypes: ["media"], limit: 3 },
        { surface: "speaker", podcastId: null, nomineeProfileId: p.nomineeProfileId, assetTypes: ["media", "link"] },
      ];
      for (const q of queries) same(`${driver} ${p.podcastSlug}/${p.nomineeSlug} ${JSON.stringify(q)}`, await listEmbeddedMedia(db, q), await oldListEmbeddedMedia(db, q));
    }
  }
  covered("embedded", ["\"assetType\":\"media\"", "\"assetType\":\"link\"", "\"submitter\":{", "\"status\":\"pending\""]);
});

test("topics: the builder's runner returns the old page for every filter, sort, page and viewer", async () => {
  const [{ rows: voters }] = [(await demo.execute(sql`select voter_id from topic_votes limit 1`)) as unknown as { rows: { voter_id: string }[] }];
  const viewer = voters[0]?.voter_id ?? null;
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const queries: Parameters<typeof oldListTopicsWithStats>[1][] = [
        { podcastId: p.podcastId, speakerProfileId: p.nomineeProfileId, type: "statement", sort: "most_upvoted", trendingDays: 30, limit: 5, offset: 0 },
        { podcastId: p.podcastId, speakerProfileId: p.nomineeProfileId, type: "question", sort: "most_upvoted", trendingDays: 30, limit: 5, offset: 0 },
        { podcastId: p.podcastId, sort: "trending", limit: 3, offset: 1, userId: viewer },
        { podcastId: p.podcastId, sort: "most_recent", source: "user", limit: 50 },
        { podcastId: p.podcastId, source: "ai", limit: 0 },
      ];
      for (const q of queries) same(`${driver} ${p.podcastSlug} ${JSON.stringify(q)}`, await listTopicsWithStats(db, q), await oldListTopicsWithStats(db, q));
    }
  }
  covered("topics", ["\"type\":\"statement\"", "\"type\":\"question\"", "\"has_voted\":true", "\"categories\":[\""]);
});

/** The money reads the old bundles took (`nominationPageMoneyReads`, removed with them). */
const oldMoney = (db: Db): FrozenPledgeReads => ({
  pledgeStats: (subject) => getPublicPledgeStats(db, subject),
  signerFlags: async (subject, signerIds, read) => ({
    boosted: read.boosted ? await getBoostedProfileIds(db, { ...subject, profileIds: signerIds }) : new Map(),
    pledged: read.pledged ? await getPledgedProfileIds(db, { ...subject, profileIds: signerIds }) : new Map(),
  }),
});

const pick = (row: Record<string, unknown> | null, keys: string[]) => (row ? Object.fromEntries(keys.map((k) => [k, row[k]])) : row);

const VISIBILITIES = [
  SECTION_VISIBILITY_DEFAULTS,
  { ...SECTION_VISIBILITY_DEFAULTS, hero_speaker_overlay: true, stats: true, shape: true, featured_videos: true },
  Object.fromEntries(Object.keys(SECTION_VISIBILITY_DEFAULTS).map((k) => [k, false])),
];

/** The new core for a pair, for the bundles that take their ids and switches from it. */
async function coreOf(db: Db, p: Pair, sectionDefaults: Record<string, boolean>): Promise<NominationPageCoreBundle> {
  const core = await getNominationPageCore(db, { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, sectionDefaults });
  assert.ok(core, `${p.podcastSlug}/${p.nomineeSlug} has a core`);
  return core;
}

test("core: one statement, the old bundle on every pair and visibility (plus the money switches it now hands on)", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      for (const sectionDefaults of VISIBILITIES) {
        const query = { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, sectionDefaults };
        const { money_flag_gates: gates, ...core } = (await getNominationPageCore(db, query))!;
        same(`${driver} ${p.podcastSlug}/${p.nomineeSlug}`, core, await oldCore(db, query, oldMoney(db)));
        assert.equal(typeof gates.boosted, "boolean");
      }
    }
    assert.equal(await getNominationPageCore(db, { podcastSlug: pairs[0].podcastSlug, nomineeSlug: "nobody-000000", sectionDefaults: SECTION_VISIBILITY_DEFAULTS }), null);
  }
  covered("core", ["\"share_templates\":[{", "\"sponsors\":[{", "\"host_profiles\":[{", "\"pledge_stats\":{\"total_amount_cents\":", "\"metadata\":{"]);
});

const SECTION_KEYS = ["topics", "questions", "total_topics", "total_questions", "signatures", "total_signatures", "featured_signatures", "total_featured_signatures", "videos", "total_videos"];

test("sections: one statement (topics, questions, supporters + money flags, videos), the old lists on every pair and visibility", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      for (const [sectionDefaults, limits] of VISIBILITIES.flatMap((v) => [[v, { topics: 5, signatures: 6, featured_signatures: 6, videos: 12 }], [v, { topics: 1, signatures: 50, featured_signatures: 2, videos: 1 }]] as const)) {
        const old = await oldSections(db, { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, sectionDefaults, limits }, oldMoney(db));
        // By the route's slugs (the page's first wave) and by ids: the same lists.
        for (const pair of [{ podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug }, { podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId }]) {
          const next = await getNominationPageSections(db, { pair, sectionDefaults, limits });
          same(`${driver} ${p.podcastSlug}/${p.nomineeSlug} ${Object.keys(pair)[0]}`, pick(next as unknown as Record<string, unknown>, SECTION_KEYS), pick(old as Record<string, unknown>, SECTION_KEYS));
        }
      }
    }
  }
  covered("sections", ["\"boosted\":true", "\"pledged\":true", "\"display_name\":\"Anonymous\"", "\"signer\":{\"id\"", "\"videos\":[{", "\"topics\":[{", "\"questions\":[{", "\"featured_signatures\":[{"]);
});

test("supporter pages: one statement with the flags over every page's signers, the old pages", async () => {
  const pages = [{ limit: 6 }, { filter: { featuredOnly: true }, limit: 6 }, { filter: { withComment: true }, limit: 40 }];
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const core = await coreOf(db, p, SECTION_VISIBILITY_DEFAULTS);
      const subject = { podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId };
      same(`${driver} ${p.podcastSlug}/${p.nomineeSlug}`, await listSupporterPages(db, { ...subject, pages, gates: core.money_flag_gates }), await oldSupporterPages(db, { ...subject, pages }, oldMoney(db)));
    }
  }
  covered("supporter pages", ["\"boosted\":true", "\"pledged\":true", "\"boost_amount_cents\":750"]);
});

test("discovery: one statement by the route's slugs (or ids), the old footer", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const limits = { other_nominees: 3, cross_podcast: 100 };
      const old = await oldDiscovery(db, { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, limits });
      same(`${driver} ${p.podcastSlug}/${p.nomineeSlug}`, await getNominationPageDiscovery(db, { pair: { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug }, limits }), old);
      same(`${driver} ${p.podcastSlug}/${p.nomineeSlug} ids`, await getNominationPageDiscovery(db, { pair: { podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId }, limits }), old);
    }
    const unknown = { podcastSlug: pairs[0].podcastSlug, nomineeSlug: "nobody-000000" };
    same(`${driver} discovery unknown slug`, await getNominationPageDiscovery(db, { pair: unknown }), await oldDiscovery(db, unknown));
  }
  covered("discovery", ["\"other_nominees\":[{", "\"cross_podcast_votes\":[{"]);
});

test("content: one statement holds the sections, the discovery footer and the Deep Dive links, each the old answer", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of [...pairs, { ...pairs[0], nomineeSlug: "nobody-000000" }]) {
      const slugs = { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug };
      const limits = { topics: 5, signatures: 6, featured_signatures: 6, videos: 12 };
      const discoveryLimits = { other_nominees: 3, cross_podcast: 3 };
      const content = await getNominationPageContent(db, { pair: slugs, sectionDefaults: SECTION_VISIBILITY_DEFAULTS, limits, discoveryLimits, deepDiveLinks: 6 });
      const label = `${driver} ${p.podcastSlug}/${p.nomineeSlug}`;
      const oldS = await oldSections(db, { ...slugs, sectionDefaults: SECTION_VISIBILITY_DEFAULTS, limits }, oldMoney(db));
      same(`${label} sections`, pick(content.sections as unknown as Record<string, unknown>, SECTION_KEYS), pick(oldS as Record<string, unknown>, SECTION_KEYS));
      same(`${label} discovery`, content.discovery, await oldDiscovery(db, { ...slugs, limits: discoveryLimits }));
      const oldLinks = await oldListEmbeddedMedia(db, { surface: "nomination", podcastId: p.podcastId, nomineeProfileId: p.nomineeSlug === "nobody-000000" ? "00000000-0000-0000-0000-000000000000" : p.nomineeProfileId, assetTypes: ["link"], limit: 6 });
      same(`${label} deep dive`, { total: content.deep_dive.total, rows: content.deep_dive.rows }, oldLinks);
    }
  }
  covered("content", ["\"https://example.com/read\"", "\"other_nominees\":[{", "\"topics\":[{"]);
});

test("catalysts and updates: their runners return the old pages", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const subject = { podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId };
      for (const limit of [1, 8, 100]) same(`${driver} catalysts ${p.podcastSlug}/${p.nomineeSlug} ${limit}`, await listCatalysts(db, { ...subject, limit }), await oldListCatalysts(db, { ...subject, limit }));
      for (const limit of [1, 5, undefined]) same(`${driver} updates ${p.podcastSlug}/${p.nomineeSlug} ${limit}`, await listNominationUpdates(db, { pair: subject, limit }), await oldUpdates(db, { pair: subject, limit }));
      // By the route's slugs (the page's first wave): the same pages.
      const slugs = { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug };
      same(`${driver} catalysts by slugs ${p.podcastSlug}`, await listCatalysts(db, { ...slugs, limit: 12 }), await oldListCatalysts(db, { ...subject, limit: 12 }));
      same(`${driver} updates by slugs ${p.podcastSlug}`, await listNominationUpdates(db, { pair: slugs, limit: 2 }), await oldUpdates(db, { pair: subject, limit: 2 }));
    }
  }
  covered("catalysts and updates", ["\"catalysts\":[{", "\"rally_count\":", "\"updates\":[{"]);
});

test("voices: one statement, media first then links, gives the two old lists' rows and totals (and Others' links)", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const subjects = [
        { surface: "nomination" as const, podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId },
        { surface: "podcast" as const, podcastId: p.podcastId, nomineeProfileId: null },
        { surface: "speaker" as const, podcastId: null, nomineeProfileId: p.nomineeProfileId },
      ];
      for (const subject of subjects) {
        for (const shown of [1, 2, 6]) {
          const media = await oldListEmbeddedMedia(db, { ...subject, assetTypes: ["media"], limit: shown });
          const links = await oldListEmbeddedMedia(db, { ...subject, assetTypes: ["link"], limit: shown });
          const label = `${driver} ${p.podcastSlug}/${p.nomineeSlug} ${subject.surface} ${shown}`;
          same(label, await listVoicesPage(db, { ...subject, shown }), {
            media: { rows: media.rows, total: media.total },
            links: { rows: links.rows.slice(0, Math.max(0, shown - media.rows.length)), total: links.total },
          });
          same(`${label} others`, await listVoicesPage(db, { ...subject, shown, linkList: true }), { media: { rows: media.rows, total: media.total }, links: { rows: links.rows, total: links.total } });
          if (subject.surface === "nomination") {
            // By the route's slugs (the nomination page's first wave): the same page.
            const bySlugs = { surface: "nomination" as const, podcastId: null, nomineeProfileId: null, pair: { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug } };
            same(`${label} by slugs`, await listVoicesPage(db, { ...bySlugs, shown }), await listVoicesPage(db, { ...subject, shown }));
            same(`${label} links by slugs`, await listEmbeddedMedia(db, { ...bySlugs, assetTypes: ["link"], limit: shown }), links);
          }
        }
      }
    }
  }
  covered("voices", ["\"assetType\":\"link\"", "\"submitter\":{"]);
});

test("entity: one statement holds the core and the og:image page facts, each the old answer", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of [...pairs, { ...pairs[0], nomineeSlug: "nobody-000000" }]) {
      for (const sectionDefaults of VISIBILITIES) {
        const query = { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, sectionDefaults };
        const label = `${driver} ${p.podcastSlug}/${p.nomineeSlug}`;
        const entity = await getNominationPageEntity(db, query);
        same(`${label} core`, entity.core, await getNominationPageCore(db, query));
        if (entity.core) {
          const { money_flag_gates: _gates, ...core } = entity.core;
          same(`${label} core (oracle)`, core, await oldCore(db, query, oldMoney(db)));
        }
        const ref = { page: "nomination" as const, ids: { podcast: p.podcastSlug, person: p.nomineeSlug } };
        same(`${label} og`, entity.og, await resolvePage(db, ref));
        same(`${label} og (oracle)`, entity.og, await oldNominationPage(db, ref));
      }
    }
  }
  covered("entity", ["\"share_templates\":[{", "\"sponsors\":[{", "\"ctaConfig\":", "\"person\":{\"id\""]);
});

test("section pages: one statement holds the beneficiaries and the first pages of voices, Shape, catalysts and updates, each its runner's (and the old) answer", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of [...pairs, { ...pairs[0], nomineeSlug: "nobody-000000" }]) {
      const slugs = { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug };
      const label = `${driver} ${p.podcastSlug}/${p.nomineeSlug}`;
      for (const [shown, catalystLimit, updateLimit, shapeLimit] of [[6, 12, 2, 4], [1, 1, 1, 1]] as const) {
        const filter = { pair: slugs };
        const shape = { rows: { ...filter, type: null, sort: "most_upvoted" as const, trendingDays: 7, limit: shapeLimit, offset: 0, userId: null }, counts: filter };
        const pages = await getNominationSectionPages(db, { pair: slugs, voices: { shown }, shape, catalysts: { limit: catalystLimit }, updates: { limit: updateLimit } });
        same(`${label} beneficiaries`, pages.beneficiaries, await findBeneficiariesBySlug(db, slugs));
        same(`${label} beneficiaries (oracle)`, pages.beneficiaries, await oldBeneficiariesBySlug(db, slugs));
        same(`${label} voices ${shown}`, pages.voices, await listVoicesPage(db, { surface: "nomination", podcastId: null, nomineeProfileId: null, pair: slugs, shown }));
        same(`${label} shape ${shapeLimit}`, pages.shape, await readTopicsPage(db, shape));
        same(`${label} catalysts ${catalystLimit}`, pages.catalysts, await listCatalysts(db, { ...slugs, limit: catalystLimit }));
        same(`${label} updates ${updateLimit}`, pages.updates, await listNominationUpdates(db, { pair: slugs, limit: updateLimit }));
        if (p.nomineeSlug !== "nobody-000000") {
          const subject = { podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId };
          same(`${label} catalysts (oracle)`, pages.catalysts, await oldListCatalysts(db, { ...subject, limit: catalystLimit }));
          same(`${label} updates (oracle)`, pages.updates, await oldUpdates(db, { pair: subject, limit: updateLimit }));
        }
      }
    }
  }
  covered("section pages", ["\"catalysts\":[{", "\"updates\":[{", "\"assetType\":\"media\"", "\"rows\":[{\"id\"", "\"organization\":{"]);
});
