// The live tier's builders, id-keyed boards and the one-statement live bundle return the bytes the
// reads before them returned (`_oracle/live.ts`, frozen on 2026-10-20): every demo pair, through demo
// mode's PGlite driver and through the live client (node-postgres over the wire, `_wire.ts`).
// `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { getNominationBoostBoard, getNominationPageBoosting } from "@/services/boosts";
import { getNominationCounts, getNominationPageCore, getNominationPageLive, listSupporterPages, type MoneyFlagGates } from "@/services/nominations";
import { getNominationPagePledging, getNominationPledgeBoard, getPledgeLeaderboard, getPledgeTotalsByCause, listPublicPledgeActivity } from "@/services/pledges";
import { SECTION_VISIBILITY_DEFAULTS } from "@/lib/nomination/sections";
import * as old from "./_oracle/live";
import { listActivity as oldListActivity } from "./_oracle/activity";
import { listActivity } from "@/services/discovery/activity";
import type { ActivityQuery } from "@/services/discovery/types";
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

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

/**
 * This process's copy of the demo database gets boosts a signer paid (one pending, one with no
 * profile, a microsecond paid_at), and pledging switched on for every pair that has pledges, so every
 * board, flag and total is compared on real rows.
 */
async function seedWhatTheDemoLacks(db: Db, p: Pair) {
  const run = (q: ReturnType<typeof sql>) => db.execute(q);
  const [signer] = ((await run(sql`select signer_id from nomination_signatures where podcast_id = ${p.podcastId} and nominee_profile_id = ${p.nomineeProfileId} and signer_id is not null and is_public order by created_at desc limit 1`)) as unknown as { rows: { signer_id: string }[] }).rows;
  await run(sql`insert into nomination_boosts (podcast_id, nominee_profile_id, profile_id, amount_cents, status, paid_at) values
    (${p.podcastId}, ${p.nomineeProfileId}, ${signer.signer_id}, 500, 'paid', '2026-10-02 10:00:00.987654+00'),
    (${p.podcastId}, ${p.nomineeProfileId}, ${signer.signer_id}, 250, 'paid', '2026-10-03 11:00:00+00'),
    (${p.podcastId}, ${p.nomineeProfileId}, null, 125, 'paid', null),
    (${p.podcastId}, ${p.nomineeProfileId}, ${signer.signer_id}, 999, 'pending', null)`);
  await run(sql`update podcast_nomination_metadata set pledge_enabled = true where (podcast_id, nominee_profile_id) in (select podcast_id, nominee_profile_id from podcast_pledges)`);
  await run(sql`insert into podcast_nomination_metadata (podcast_id, nominee_profile_id, pledge_enabled)
    select distinct pp.podcast_id, pp.nominee_profile_id, true from podcast_pledges pp
    where pp.nominee_profile_id is not null and not exists (select 1 from podcast_nomination_metadata m where m.podcast_id = pp.podcast_id and m.nominee_profile_id = pp.nominee_profile_id)`);
}

const drivers = () => [
  ["pglite", demo],
  ["wire", live],
] as const;

const seen: string[] = [];

/** The same bytes, or the first difference. */
function same(label: string, actual: unknown, expected: unknown) {
  const bytes = JSON.stringify(expected);
  assert.equal(JSON.stringify(actual), bytes, label);
  seen.push(bytes);
}

/** Every one of these was compared on real rows (a substring of the expected JSON seen at least once). */
function covered(name: string, needles: string[]) {
  for (const needle of needles) assert.ok(seen.some((json) => json.includes(needle)), `${name}: no comparison carried ${needle}`);
}

const ids = (p: Pair) => ({ podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId });

/** The switches `core` hands on (read once per request by the page). */
async function gatesOf(db: Db, p: Pair): Promise<MoneyFlagGates> {
  const core = await getNominationPageCore(db, { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, sectionDefaults: SECTION_VISIBILITY_DEFAULTS });
  assert.ok(core, `${p.podcastSlug}/${p.nomineeSlug} has a core`);
  return core.money_flag_gates;
}

/** The function left a group's order to the plan: compare its rows by key. */
const byOrg = <T extends { organization_id: string }>(rows: T[]) => [...rows].sort((a, b) => a.organization_id.localeCompare(b.organization_id));

test("counts, pledge board, per-cause totals and pledge activity: the builders' runners return the old reads", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const label = `${driver} ${p.podcastSlug}/${p.nomineeSlug}`;
      same(`${label} counts`, await getNominationCounts(db, ids(p)), await old.getNominationCounts(db, ids(p)));
      for (const limit of [1, 3, 10, 500]) same(`${label} leaderboard ${limit}`, await getPledgeLeaderboard(db, { ...ids(p), limit }), await old.getPledgeLeaderboard(db, { ...ids(p), limit }));
      same(`${label} by cause`, await getPledgeTotalsByCause(db, ids(p)), byOrg(await old.getPledgeTotalsByCause(db, ids(p))));
      for (const limit of [1, 10, 50]) {
        same(`${label} activity ${limit}`, await listPublicPledgeActivity(db, { ...ids(p), limit }), await old.listPublicPledgeActivity(db, { ...ids(p), limit }));
        same(`${label} show activity ${limit}`, await listPublicPledgeActivity(db, { podcastId: p.podcastId, limit }), await old.listPublicPledgeActivity(db, { podcastId: p.podcastId, limit }));
      }
      const query = { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, limit: 7 };
      const before = await old.getNominationPagePledging(db, query);
      same(`${label} pledging by slugs`, await getNominationPagePledging(db, query), before);
      same(`${label} pledging by ids`, await getNominationPledgeBoard(db, { ...ids(p), enabled: before.pledge_enabled, limit: 7 }), before);
    }
    same(`${driver} site activity`, await listPublicPledgeActivity(db, { limit: 50 }), await old.listPublicPledgeActivity(db, { limit: 50 }));
  }
  covered("pledge reads", ["\"is_founder\":true", "\"named_backer_total\":", "\"organization_id\":", "\"nominee_name\":", "\"board\":[{", "\"signatureCount\":"]);
});

test("boost board: by slugs (with a viewer and every limit) and by ids, the old board", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const label = `${driver} ${p.podcastSlug}/${p.nomineeSlug}`;
      const [viewer] = ((await db.execute(sql`select profile_id from nomination_boosts where podcast_id = ${p.podcastId} and nominee_profile_id = ${p.nomineeProfileId} and profile_id is not null and status = 'paid' group by profile_id order by count(*) desc, profile_id limit 1`)) as unknown as { rows: { profile_id: string }[] }).rows;
      for (const limit of [0, 1, 10, null]) {
        const query = { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, limit, viewerProfileId: viewer?.profile_id ?? null };
        same(`${label} boosting ${limit}`, await getNominationPageBoosting(db, query), await old.getNominationPageBoosting(db, query));
      }
      const before = await old.getNominationPageBoosting(db, { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, limit: 10 });
      const { boosted } = await gatesOf(db, p);
      assert.equal(boosted, before.boost_enabled, `${label}: core's switch is the board's`);
      same(`${label} boost board by ids`, await getNominationBoostBoard(db, { ...ids(p), enabled: boosted, limit: 10 }), before);
    }
  }
  covered("boost board", ["\"paid_at\":\"2026-10-02T10:00:00.987Z\"", "\"paid_at\":null", "\"my_boost_count\":2", "\"display_name\":null", "\"boosts\":[{"]);
});

const LIMITS = { boosts: 10, pledgeBoard: 7, pledgeActivity: 10 };
const SUPPORTERS = [{ limit: 6 }, { filter: { featuredOnly: true }, limit: 6 }, { filter: { withComment: true }, limit: 6 }];

test("the live bundle: one statement, each part the old read (count, pledge totals, supporters + flags, both boards, causes, pledge activity)", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const gates = await gatesOf(db, p);
      // By the route's slugs (the page's first wave) and by ids: the statement resolves the pair and its switches.
      for (const pair of [{ podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug }, ids(p)]) {
        const label = `${driver} ${p.podcastSlug}/${p.nomineeSlug} ${Object.keys(pair)[0]}`;
        const next = (await getNominationPageLive(db, { pair, supporters: SUPPORTERS, limits: LIMITS }))!;
        assert.ok(next, label);
        same(`${label} ids`, next.ids, ids(p));
        same(`${label} count`, next.signature_count, (await old.getNominationCounts(db, ids(p))).signatureCount);
        same(`${label} pledge stats`, next.pledge_stats, await old.getPublicPledgeStats(db, ids(p)));
        same(`${label} supporters`, next.supporters, await listSupporterPages(db, { ...ids(p), pages: SUPPORTERS, gates }));
        same(`${label} boosting`, next.boosting, await old.getNominationPageBoosting(db, { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, limit: LIMITS.boosts }));
        same(`${label} pledging`, next.pledging, await old.getNominationPagePledging(db, { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, limit: LIMITS.pledgeBoard }));
        same(`${label} causes`, next.pledge_totals_by_cause, byOrg(await old.getPledgeTotalsByCause(db, ids(p))));
        same(`${label} pledge activity`, next.pledge_activity, gates.pledged ? await old.listPublicPledgeActivity(db, { ...ids(p), limit: LIMITS.pledgeActivity }) : []);
      }
    }
  }
  covered("live bundle", ["\"boosted\":true", "\"pledged\":true", "\"pledge_count\":", "\"rank\":1", "\"pledge_id\":", "\"boost_count\":"]);
});

test("the live bundle runs as one statement", async () => {
  const p = pairs[0];
  const gates = await gatesOf(demo, p);
  const client = (live as unknown as { $client: Pool }).$client;
  let statements = 0;
  const query = client.query.bind(client);
  (client as unknown as { query: unknown }).query = (...args: Parameters<Pool["query"]>) => {
    statements++;
    return query(...args);
  };
  try {
    await getNominationPageLive(live, { pair: { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug }, supporters: SUPPORTERS, limits: LIMITS });
    assert.equal(statements, 1);
  } finally {
    (client as unknown as { query: unknown }).query = query;
  }
  assert.equal(typeof gates.boosted, "boolean");
});

const ALL_KINDS = ["vote", "topic", "question", "video", "topic_upvote", "topic_comment", "topic_share", "nomination_share", "podcast_favorite", "speaker_favorite"] as const;

test("activity core: one statement, the old feed for every filter, kind set, page, cursor and count", async () => {
  const one = (rows: unknown) => (rows as { rows: Record<string, string>[] }).rows[0];
  const fan = one(await demo.execute(sql`select signer_id as id from nomination_signatures where signer_id is not null and is_public group by signer_id order by count(*) desc limit 1`)).id;
  const team = one(await demo.execute(sql`select creator_id as id from topics where creator_id is not null limit 1`)).id;
  for (const [driver, db] of drivers()) {
    const queries: ActivityQuery[] = [
      { types: ALL_KINDS, limit: 5, withCount: true },
      { types: ALL_KINDS, limit: 50 },
      { types: ["vote", "topic", "question"], excludeActorIds: [team], limit: 20, sinceDays: 400 },
      { types: ALL_KINDS, filter: { actorProfileId: fan }, limit: 3, withCount: true },
      { types: ["vote", "speaker_favorite"], filter: { nomineeProfileId: pairs[0].nomineeProfileId }, limit: 4, withCount: true },
      { types: ["vote", "topic", "question"], filter: { podcastId: pairs.map((p) => p.podcastId), nomineeProfileId: pairs.map((p) => p.nomineeProfileId) }, limit: 120 },
      { types: ["vote", "podcast_favorite"], filter: { podcastId: pairs[0].podcastId, nomineeProfileId: pairs[0].nomineeProfileId }, limit: 10, withCount: true },
      { types: ["speaker_favorite"], filter: { podcastId: pairs[0].podcastId }, limit: 10, withCount: true },
      { types: ALL_KINDS, filter: { actorProfileId: "00000000-0000-0000-0000-000000000000" }, limit: 10, withCount: true },
    ];
    for (const q of queries) {
      let query: ActivityQuery = q;
      for (let pageNo = 0; pageNo < 3; pageNo++) {
        const before = await oldListActivity(db, query);
        same(`${driver} activity ${JSON.stringify(query)}`, await listActivity(db, query), before);
        if (!before.nextCursor) break;
        query = { ...query, cursor: before.nextCursor, withCount: false };
      }
    }
  }
  covered("activity", ["\"kind\":\"vote\"", "\"kind\":\"topic\"", "\"kind\":\"question\"", "\"nextCursor\":\"", "\"total\":", "\"nominee\":{", "\"podcast\":{"]);
});

test("activity core runs as one statement", async () => {
  const client = (live as unknown as { $client: Pool }).$client;
  let statements = 0;
  const query = client.query.bind(client);
  (client as unknown as { query: unknown }).query = (...args: Parameters<Pool["query"]>) => {
    statements++;
    return query(...args);
  };
  try {
    await listActivity(live, { types: ALL_KINDS, filter: { podcastId: pairs[0].podcastId }, limit: 10, withCount: true });
    assert.equal(statements, 1);
  } finally {
    (client as unknown as { query: unknown }).query = query;
  }
});

test("live bundle: a switch turned off hides its board and flags at once (the statement reads the switches now)", async () => {
  const p = pairs[0];
  const ids = { podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId };
  const query = { pair: ids, supporters: [{ limit: 50 }], limits: { boosts: 10, pledgeBoard: 10, pledgeActivity: 10 } };
  const on = (await getNominationPageLive(demo, query))!;
  assert.ok(on.boosting.boosts.length > 0, "the seeded pair has a boost board");
  assert.ok(on.supporters[0].rows.some((r) => r.boosted === true));
  const [config] = ((await demo.execute(sql`select page_config from podcasts where id = ${p.podcastId}`)) as unknown as { rows: { page_config: unknown }[] }).rows;
  await demo.execute(sql`update podcasts set page_config = coalesce(page_config, '{}'::jsonb) || '{"boost_enabled": false}'::jsonb where id = ${p.podcastId}`);
  try {
    const off = (await getNominationPageLive(demo, query))!;
    assert.equal(off.boosting.boost_enabled, false);
    assert.deepEqual(off.boosting.boosts, []);
    assert.ok(off.supporters[0].rows.every((r) => r.boosted === false), "no boost flag on a supporter");
  } finally {
    await demo.execute(sql`update podcasts set page_config = ${config.page_config === null ? null : JSON.stringify(config.page_config)}::jsonb where id = ${p.podcastId}`);
  }
});
