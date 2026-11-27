// The browse indexes' rankings and their money in ONE statement (`getDiscoveryBundle` with `money`, through
// `rankingsWithMoney`) return the bytes the reads before them returned: each ranking as the frozen ranking
// (`_oracle/shellReads.ts`), the money as the frozen money reads over the rankings' show ids
// (`_oracle/gridTotals.ts`), and so every card as before, for each page's own rankings, through both drivers
// (demo PGlite and the live client over the wire). And each such read is now one wave of one statement (it
// was the rankings, then their money: two waves), through the page's own loader over the wire with a
// round trip's latency. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { connectLive, getDb, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { getDiscoveryBundle, type RankNominationsQuery } from "@/services/discovery";
import { moneyFromRows } from "@/services/pledges/totals";
import { buildNominationBoostTotals, buildNominationPledgeTotals } from "@/lib/pledging/nominationTotals";
import { PODCASTS_INDEX_LIMITS, SPEAKERS_INDEX_LIMITS } from "@/lib/browse/pageLimits";
import { nominationCard } from "@/app/_shared/lib/browseCards";
import { rankNominations as oldRanking } from "./_oracle/shellReads";
import { listNominationPledgeTotals as oldPledgeTotals, listPaidBoostRows as oldBoostRows } from "./_oracle/gridTotals";
import { serveOverTcp, type ServedPglite } from "./_wire";
import { installServerRender } from "./_render";

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let slow: ServedPglite;
let loaders: Record<string, () => Promise<unknown>> = {};
let pages: Record<string, { rankings: Record<string, RankNominationsQuery>; money: readonly string[] }> = {};

const sorted = (rows: unknown[]) => rows.map((r) => JSON.stringify(r)).sort();
const LATENCY_MS = 300;

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  // Paid and unpaid boosts on some nominations, if the demo has none, so the money is compared on real rows.
  const [boosts] = ((await demo.execute(sql`select count(*)::int as n from nomination_boosts where status = 'paid'`)) as unknown as { rows: { n: number }[] }).rows;
  if (boosts.n === 0) {
    await demo.execute(sql`insert into nomination_boosts (podcast_id, nominee_profile_id, profile_id, amount_cents, status)
      select podcast_id, nominee_profile_id, signer_id, 300 + (row_number() over ())::int, case when row_number() over () % 4 = 0 then 'pending' else 'paid' end
      from (select distinct on (podcast_id, nominee_profile_id) podcast_id, nominee_profile_id, signer_id from nomination_signatures where signer_id is not null order by podcast_id, nominee_profile_id, created_at limit 12) s`);
  }
  // The pages' loaders read through the app's client, here over the wire with a round trip's latency.
  slow = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = slow.url;
  await getDb();
  // The pages' own rankings, from their loaders (required after the render stand-ins: they import Next).
  installServerRender();
  const nominations = require("@/app/(app)/nominations/_lib/loaders");
  const explore = require("@/app/(app)/explore/_lib/loaders");
  loaders = {
    "/nominations pools": nominations.loadPools,
    "/explore pools": explore.loadPools,
    "/speakers hottest": require("@/app/(app)/speakers/_lib/loaders").loadHottest,
    "/podcasts closer": require("@/app/(app)/podcasts/(index)/_lib/loaders").loadCloser,
  };
  pages = {
    "/nominations pools": { rankings: nominations.POOL_RANKINGS, money: Object.keys(nominations.POOL_RANKINGS) },
    "/explore pools": { rankings: explore.POOL_RANKINGS, money: explore.POOL_MONEY },
    "/speakers hottest": { rankings: { rows: { limit: SPEAKERS_INDEX_LIMITS.hottest, windowDays: 30 } }, money: ["rows"] },
    "/speakers closer": { rankings: { rows: { limit: SPEAKERS_INDEX_LIMITS.closer, windowDays: null } }, money: ["rows"] },
    "/podcasts closer": { rankings: { rows: { limit: PODCASTS_INDEX_LIMITS.closer } }, money: ["rows"] },
    "an empty ranking": { rankings: { rows: { limit: 10, podcastId: "00000000-0000-4000-8000-000000000000" } }, money: ["rows"] },
  };
});

after(async () => {
  await (live as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  await ((await getDb()) as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  await stop();
  await slow.close();
});

test("each page's rankings and their money, one statement: the frozen rankings, the frozen money, the same cards", async () => {
  let moneyRows = 0;
  let cards = 0;
  for (const [driver, db] of [["pglite", demo], ["live", live]] as const) {
    for (const [page, { rankings, money }] of Object.entries(pages)) {
      const bundle = await getDiscoveryBundle(db, { nominations: rankings, money });
      const before: Record<string, Awaited<ReturnType<typeof oldRanking>>> = {};
      for (const [name, query] of Object.entries(rankings)) {
        before[name] = await oldRanking(db, query);
        assert.equal(JSON.stringify(bundle.nominations[name]), JSON.stringify(before[name]), `${driver} ${page}: ${name}`);
      }
      const podcastIds = Array.from(new Set(money.flatMap((name) => before[name].map((n) => n.podcast.id))));
      const pledges = await oldPledgeTotals(db, { podcastIds });
      const boosts = await oldBoostRows(db, { podcastIds });
      assert.ok(bundle.money, `${driver} ${page}: money read`);
      assert.deepEqual(sorted(bundle.money.pledges), sorted(pledges), `${driver} ${page}: pledge totals`);
      assert.deepEqual(sorted(bundle.money.boosts), sorted(boosts), `${driver} ${page}: boost rows`);
      moneyRows += pledges.length + boosts.length;
      const now = moneyFromRows(bundle.money);
      const then = { pledges: buildNominationPledgeTotals(pledges), boosts: buildNominationBoostTotals(boosts) };
      for (const name of money) {
        for (const n of before[name]) {
          assert.deepEqual(nominationCard(n, now), nominationCard(n, then), `${driver} ${page}: ${name} card ${n.podcast.id}:${n.nominee.id}`);
          cards++;
        }
      }
    }
  }
  console.info(`[browse money] ${cards} cards, ${moneyRows} money rows compared`);
  assert.ok(cards > 0 && moneyRows > 0, "cards with money were compared");
});

test("each page's rankings-and-money read: one wave, one statement", async () => {
  const log = console.log;
  console.log = () => undefined;
  try {
    for (const [page, load] of Object.entries(loaders)) {
      const report = await slow.record(load);
      assert.ok(report.lateMs < LATENCY_MS / 2, `${page}: every answer within its round trip`);
      assert.deepEqual([report.waves, report.statements.length], [1, 1], `${page}: ${report.waves} waves, ${report.statements.length} statements`);
    }
  } finally {
    console.log = log;
  }
});
