// The nomination page's swap reads (`services/nominations/swaps.ts`): each is ONE statement, returns
// the bytes its list's runner returns, and its gate decides as the page's core does. Every demo pair,
// through demo mode's PGlite driver and the live client over the wire (`_wire.ts`).
// `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { listCatalysts } from "@/services/catalysts";
import {
  getNominationPageCore,
  getPairGate,
  listNominationUpdates,
  listRecentlyVotedNominations,
  listSupporterPages,
  pageRecentlyVotedNominations,
  readActivitySwap,
  readCatalystsSwap,
  readShapeSwap,
  readSupportersSwap,
  readUpdatesSwap,
  readVoicesSwap,
  readVoteCardSwap,
} from "@/services/nominations";
import { countTopicTabs, listTopicsWithStats, readTopicsPage, type TopicsWithStatsQuery } from "@/services/topics";
import { listRecentlyVotedNominations as oldRecentlyVoted } from "./_oracle/recent";
import { SECTION_VISIBILITY_DEFAULTS } from "@/lib/nomination/sections";
import { serveOverTcp } from "./_wire";
import { seedLiveDb } from "./_liveSeed";
import { getNominationBoostBoard } from "@/services/boosts";
import { getNominationPledgeBoard, getPublicPledgeStats, listPublicPledgeActivity } from "@/services/pledges";
import { listVoicesPage, nominationVideosQuery } from "@/services/media";
import { pageOf, rowOf } from "@/db/bundle";

type Pair = { podcastId: string; nomineeProfileId: string; podcastSlug: string; nomineeSlug: string };

let demo: Db;
let live: Db;
let pg: PGlite;
let stop: () => Promise<void>;
let pairs: Pair[] = [];
let statements = 0;

before(async () => {
  demo = await getDemoDb();
  pg = (demo as unknown as { $client: PGlite }).$client;
  // Statements as the database sees them: a `query` call in process, or a Sync / simple Query off
  // the wire (a `query` runs its own protocol messages, so those are not counted twice).
  let inQuery = 0;
  const query = pg.query.bind(pg);
  (pg as unknown as { query: unknown }).query = async (...a: Parameters<PGlite["query"]>) => {
    statements++;
    inQuery++;
    try {
      return await query(...a);
    } finally {
      inQuery--;
    }
  };
  const raw = pg.execProtocolRaw.bind(pg);
  (pg as unknown as { execProtocolRaw: unknown }).execProtocolRaw = (m: Uint8Array, ...rest: unknown[]) => {
    if (!inQuery && (m[0] === 0x53 || m[0] === 0x51)) statements++;
    return (raw as (...a: unknown[]) => unknown)(m, ...rest);
  };
  const served = await serveOverTcp(pg);
  stop = served.close;
  live = connectLive(served.url);
  // The demo pairs plus the live seed (featured supporters, boosts, pledging on, a hidden pair, pages of voices).
  pairs = (await seedLiveDb(demo)).all;
  assert.ok(pairs.length > 5, "the demo has pairs to compare");
});

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

const drivers = () => [
  ["pglite", demo],
  ["wire", live],
] as const;

const ids = (p: Pair) => ({ podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId });

function same(label: string, actual: unknown, expected: unknown) {
  assert.equal(JSON.stringify(actual), JSON.stringify(expected), label);
}

/** The read's own statements (counted at the database), and its result. */
async function counted<T>(run: () => Promise<T>): Promise<[T, number]> {
  statements = 0;
  const out = await run();
  return [out, statements];
}

test("the pair's gate decides as the core does: a nomination, hidden, the money switches", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const core = await getNominationPageCore(db, { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, sectionDefaults: SECTION_VISIBILITY_DEFAULTS });
      const gate = await getPairGate(db, ids(p));
      assert.ok(gate, `${driver} ${p.podcastSlug}/${p.nomineeSlug}: a pair with signatures has a gate`);
      same(`${driver} ${p.podcastSlug}/${p.nomineeSlug} money`, gate.moneyFlagGates, core?.money_flag_gates);
      assert.equal(gate.hidden, (core?.metadata?.page_config as { hidden?: unknown } | null)?.hidden === true);
    }
    // A pair with no nomination: no gate.
    assert.equal(await getPairGate(db, { podcastId: pairs[0].podcastId, nomineeProfileId: "00000000-0000-0000-0000-000000000000" }), null);
  }
});

test("catalysts and updates swaps: the runner's page, in one statement with the gate", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      for (const limit of [12, 24, 1]) {
        const [swap, n] = await counted(() => readCatalystsSwap(db, { ids: ids(p), limit }));
        assert.equal(n, 1, `${driver} catalysts: one statement`);
        assert.ok(swap.gate);
        same(`${driver} ${p.podcastSlug}/${p.nomineeSlug} catalysts ${limit}`, swap.data, await listCatalysts(db, { ...ids(p), limit }));
      }
      for (const limit of [2, 7, 1]) {
        const [swap, n] = await counted(() => readUpdatesSwap(db, { ids: ids(p), limit }));
        assert.equal(n, 1, `${driver} updates: one statement`);
        same(`${driver} ${p.podcastSlug}/${p.nomineeSlug} updates ${limit}`, swap.data, await listNominationUpdates(db, { pair: ids(p), limit }));
      }
    }
  }
});

test("shape swap and the shared topics page: the rows and tab counts the two reads returned, in one statement", async () => {
  const [{ rows: voters }] = [(await demo.execute(sql`select voter_id from topic_votes limit 1`)) as unknown as { rows: { voter_id: string }[] }];
  const viewer = voters[0]?.voter_id ?? null;
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const counts = { podcastId: p.podcastId, speakerProfileId: p.nomineeProfileId, speakerXHandle: null };
      const views: TopicsWithStatsQuery[] = [
        { ...counts, type: null, sort: "most_upvoted", trendingDays: 7, limit: 6, offset: 0, userId: viewer },
        { ...counts, type: "question", sort: "most_recent", trendingDays: 7, limit: 11, offset: 0, userId: null },
        { ...counts, type: "statement", sort: "most_upvoted", trendingDays: 7, limit: 50, offset: 0, userId: viewer },
      ];
      for (const rows of views) {
        const expected = { rows: await listTopicsWithStats(db, rows), counts: await countTopicTabs(db, counts) };
        const [swap, n] = await counted(() => readShapeSwap(db, { ids: ids(p), rows, counts }));
        assert.equal(n, 1, `${driver} shape: one statement`);
        assert.ok(swap.gate);
        same(`${driver} ${p.podcastSlug}/${p.nomineeSlug} shape ${JSON.stringify(rows)}`, swap.data, expected);
        const [page, m] = await counted(() => readTopicsPage(db, { rows, counts }));
        assert.equal(m, 1, `${driver} topics page: one statement`);
        same(`${driver} topics page`, page, expected);
      }
    }
  }
});

test("voices swap: the section's page (media first; the links alone for Others), in one statement with the gate", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      for (const [shown, linkList] of [[6, false], [12, true], [1, false], [30, true]] as const) {
        const [swap, n] = await counted(() => readVoicesSwap(db, { ids: ids(p), shown, linkList }));
        assert.equal(n, 1, `${driver} voices: one statement`);
        assert.ok(swap.gate);
        same(`${driver} ${p.podcastSlug}/${p.nomineeSlug} voices ${shown} ${linkList}`, swap.data, await listVoicesPage(db, { surface: "nomination", ...ids(p), shown, linkList }));
      }
    }
  }
});

test("trending nominees: one statement, the old cards; a slice is the old list's slice", async () => {
  for (const [driver, db] of drivers()) {
    for (const input of [{ window: 3000, limit: 20 }, { window: 7, limit: 3 }, { window: 1, limit: 50 }]) {
      const expected = await oldRecentlyVoted(db, input);
      const [rows, n] = await counted(() => listRecentlyVotedNominations(db, input));
      assert.equal(n, 1, `${driver} trending: one statement`);
      same(`${driver} trending ${JSON.stringify(input)}`, rows, expected);
      for (const offset of [0, 6, 12, 18, 30]) {
        const page = await pageRecentlyVotedNominations(db, { ...input, offset, count: 6 });
        same(`${driver} trending slice ${offset}`, page, { rows: expected.slice(offset, offset + 6), total: expected.length });
      }
    }
  }
});

const LIMITS = { first: 6, videos: 6, boosts: 10, pledgeBoard: 10 };

test("supporters swap: the pages, flags, videos and the tab's board the runners return, in one statement with the gate", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const gate = (await getPairGate(db, ids(p)))!;
      const gates = gate.moneyFlagGates;
      const videos = pageOf(await nominationVideosQuery(db, { pair: ids(p), limit: LIMITS.videos }), rowOf).rows;
      for (const [tab, page] of [[null, 1], ["all", 2], ["featured", 3], ["comments", 1], ["comments", 2], ["boosting", 1], ["pledging", 1], ["media", 1]] as const) {
        const shown = 6 * page;
        const [swap, n] = await counted(() => readSupportersSwap(db, { ids: ids(p), tab, shown, pledges: true, limits: LIMITS }));
        assert.equal(n, 1, `${driver} supporters ${tab}: one statement`);
        assert.ok(swap.gate);
        const label = `${driver} ${p.podcastSlug}/${p.nomineeSlug} supporters ${tab} ${page}`;
        // The active list up to `shown`; both lists for the default tab; both first pages for a tab that is not a list.
        const list = { all: { limit: shown }, featured: { filter: { featuredOnly: true }, limit: shown }, comments: { filter: { withComment: true }, limit: shown } };
        const first = { all: { limit: 6 }, featured: { filter: { featuredOnly: true }, limit: 6 } };
        const [eAll, eFeatured, eComments] = await listSupporterPages(db, { ...ids(p), gates, pages: [list.all, list.featured, list.comments] });
        const [fAll, fFeatured] = await listSupporterPages(db, { ...ids(p), gates, pages: [first.all, first.featured] });
        const totalOnly = (page: { total: number }) => ({ rows: [], total: page.total });
        const expected =
          tab === "all" ? [eAll, totalOnly(eFeatured), null]
          : tab === "featured" ? [totalOnly(eAll), eFeatured, null]
          : tab === "comments" ? [totalOnly(eAll), totalOnly(eFeatured), eComments]
          : tab === null ? [eAll, eFeatured, null]
          : [fAll, fFeatured, null];
        same(label, [swap.data.all, swap.data.featured, swap.data.comments], expected);
        same(`${label} videos`, swap.data.videos, videos);
        if (tab === "boosting") same(`${label} boosts`, swap.data.boosting, await getNominationBoostBoard(db, { ...ids(p), enabled: gates.boosted, limit: LIMITS.boosts }));
        if (tab === "pledging") {
          same(`${label} pledges`, swap.data.pledging, await getNominationPledgeBoard(db, { ...ids(p), enabled: gates.pledged, limit: LIMITS.pledgeBoard }));
          same(`${label} stats`, swap.data.pledgeStats, await getPublicPledgeStats(db, ids(p)));
        }
      }
    }
  }
});

test("vote card and activity swaps: the runners' list and boards, in one statement with the gate", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      const gates = (await getPairGate(db, ids(p)))!.moneyFlagGates;
      const label = `${driver} ${p.podcastSlug}/${p.nomineeSlug}`;
      const [card, n] = await counted(() => readVoteCardSwap(db, { ids: ids(p), pledges: true, limits: LIMITS }));
      assert.equal(n, 1, `${driver} vote card: one statement`);
      const [all] = await listSupporterPages(db, { ...ids(p), gates, pages: [{ limit: 6 }] });
      same(`${label} vote card`, card.data, {
        all,
        boosting: await getNominationBoostBoard(db, { ...ids(p), enabled: gates.boosted, limit: LIMITS.boosts }),
        pledging: await getNominationPledgeBoard(db, { ...ids(p), enabled: gates.pledged, limit: LIMITS.pledgeBoard }),
      });
      const [activity, m] = await counted(() => readActivitySwap(db, { ids: ids(p), limits: { boosts: 10, pledges: 10 } }));
      assert.equal(m, 1, `${driver} activity: one statement`);
      same(`${label} activity`, activity.data, {
        boosting: await getNominationBoostBoard(db, { ...ids(p), enabled: gates.boosted, limit: 10 }),
        pledges: await listPublicPledgeActivity(db, { ...ids(p), limit: 10 }),
      });
    }
  }
});
