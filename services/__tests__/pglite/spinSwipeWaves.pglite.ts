// WAVES PER REQUEST on /spin and /swipe, the two standalone play pages. The route's real server render
// (`_render.ts`): the root layout around the page, for an uncached render (every `"use cache"` read runs, as
// at the build's prerender and each background regeneration: both pages are static shells), over the live
// client (node-postgres, the pool at the transaction pooler's size) against the demo database on the wire
// (`_wire.ts`, 500 ms per round trip). Each page is one region (the arena, the deck) on one cached read, so
// its reveal is that read's wave. /spin's pool also proves byte parity with the base's order (`_oracle/spinPool.ts`),
// through PGlite (the oracle) and the live client (the page's loader). `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import type { Db } from "@/db/client";
import { getDb, KEEP_OPEN, poolOptions } from "@/db/client";
import { appendSpinPool } from "@/services/spin";
import { spinShows } from "@/lib/spin/data";
import { formatWaves, serveOverTcp, traceCallers, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderPath, renderRequest } from "./_render";
import { readSpinPool as oldSpinPool } from "./_oracle/spinPool";

/**
 * /swipe: ONE wave, ONE statement: the site's deck (`services/spin` `loadSwipeDeck`: its three rankings in one statement,
 * `readPlay`), which leave a hidden pair out in SQL, so no hidden-pairs read beside it. History: four statements before
 * the pages' data path (each ranking its own, and the hidden pairs), two until 2026-10-22 (the hidden pairs).
 * /spin on the pool's own database (production): ONE wave, the pinned shows' check, the hidden pairs and the admin
 * top-up. History: two before 2026-10-21 (the top-up waited for the pool's check).
 * /spin on any other database (staging, previews, the demo): TWO, the check and then the re-pointing lookups
 * (`readPoolLookup`, one statement), which only a test database needs (accepted; spin.md, "Data path").
 */
const SWIPE = { waves: 1, firstWave: 1 };
const SPIN_SOURCE = { waves: 1, firstWave: 3 };
const SPIN_TEST_DB = { waves: 2, firstWave: 3 };
const LATENCY_MS = 500;
const ATTEMPTS = 3;

type Module = { default: (props: any) => any };

let demo: Db;
let served: ServedPglite;
let callerOf: (sql: string) => string | null;
let pool: Pool & { options: { max: number }; totalCount: number };
let route: { root: Module; spin: Module; swipe: Module };
let loadSpinPool: () => Promise<unknown>;
const layoutSql = new Set<string>();

before(async () => {
  demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.NEXT_PUBLIC_PREVIEW_ROUTES = "true"; // /swipe is served on preview builds only
  process.env.DATABASE_URL_POOLER = served.url;
  pool = ((await getDb()) as unknown as { $client: typeof pool }).$client;
  pool.options.max = poolOptions("postgres://u@pooler.test:6543/postgres").max;
  callerOf = traceCallers(pool, () => {
    const path = renderPath();
    return path.length ? [path[0], ...(path.length > 4 ? ["…"] : []), ...path.slice(Math.max(1, path.length - 3))].join(">") : null;
  });
  installServerRender();
  route = { root: require("@/app/layout"), spin: require("@/app/(standalone)/spin/page"), swipe: require("@/app/(standalone)/swipe/page") };
  loadSpinPool = require("@/app/_shared/sections/play/load").loadSpinPool;
  await visit(route.swipe); // compiles the lazily required modules outside a measured visit
  await visit(route.spin);
  const log = console.log;
  console.log = () => undefined;
  try {
    const { statements } = await served.record(() => renderRequest({ cookie: "" }, () => [asRoot("layouts", () => createElement(route.root.default, {}, null))]));
    for (const st of statements) layoutSql.add(st.sql);
  } finally {
    console.log = log;
  }
});

after(async () => {
  await pool.end();
  await served.close();
});

/** One uncached render, as Next renders it for a browser: the root layout around the page. */
async function visit(page: Module) {
  const tree = createElement(route.root.default, {}, createElement(page.default, {}));
  const log = console.log;
  console.log = () => undefined;
  try {
    return await served.record(() => renderRequest({ cookie: "" }, () => [asRoot("page", () => tree)]));
  } finally {
    console.log = log;
  }
}

/** A visit whose answers all came back within half their round trip (a loaded machine is measured again). */
async function exactVisit(page: Module) {
  let report!: Awaited<ReturnType<typeof visit>>;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    while (pool.totalCount > 0) await new Promise((r) => setTimeout(r, 250));
    report = await visit(page);
    if (report.lateMs < LATENCY_MS / 2) return report;
    console.info(`[play waves] attempt ${attempt}: an answer came back ${report.lateMs.toFixed(0)} ms late (machine load); measuring again`);
  }
  return report;
}

async function expectWaves(label: string, page: Module, region: string, want: { waves: number; firstWave: number }) {
  const report = await exactVisit(page);
  console.info(`[play waves] ${label}: ${formatWaves(report, { callerOf })}`);
  assert.deepEqual(report.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`), [], "no region failed");
  assert.deepEqual(report.result.signals, [], "the page renders (no notFound)");
  assert.ok(report.lateMs < LATENCY_MS / 2, `every answer within its round trip (late by ${report.lateMs.toFixed(0)} ms)`);
  assert.equal(report.waves, want.waves, `${label}: ${report.waves} waves`);
  const own = report.statements.filter((st) => st.wave === 1 && !layoutSql.has(st.sql));
  assert.equal(own.length, want.firstWave, `${label}: the page's own first wave is ${own.length} statements`);
  assert.ok(own.length <= KEEP_OPEN);
  // The reveal: the page's one region is complete as its read's last answer lands, waiting on nothing else.
  const lastAnswer = Math.max(...report.statements.filter((st) => !layoutSql.has(st.sql)).map((st) => st.doneAt));
  const done = report.result.timings.find((t) => t.component === region);
  assert.ok(done, `${region} rendered`);
  const after = done.doneAt - lastAnswer;
  assert.ok(after < LATENCY_MS / 2, `${label}: ${region} complete ${after.toFixed(0)} ms after its read's last answer`);
}

const spinPoolBytes = async () => {
  const log = console.log;
  console.log = () => undefined;
  try {
    return JSON.stringify(await loadSpinPool());
  } finally {
    console.log = log;
  }
};

test("/swipe: one wave; the deck is its one region", async () => {
  await expectWaves("/swipe", route.swipe, "Deck", SWIPE);
});

test("/spin on a test database (the demo): the check, then the re-pointing lookups; the pool is the base's bytes", async () => {
  await expectWaves("/spin (test database)", route.spin, "Arena", SPIN_TEST_DB);
  assert.equal(await spinPoolBytes(), JSON.stringify(await oldSpinPool(demo)));
});

test("/spin on the pool's own database: one wave, the top-up beside the check; the pool is the base's bytes", async () => {
  // The pool's pinned shows exist here (as on production), and an admin has topped the pool up.
  const values = spinShows.filter((s) => s.dlogosId).map((s) => sql`(${s.dlogosId}::uuid, ${s.name}, ${`spin-source-${s.key}`})`);
  await demo.execute(sql`insert into podcasts (id, name, slug) values ${sql.join(values, sql`, `)} on conflict (id) do nothing`);
  const show = spinShows[0];
  await appendSpinPool(demo, {
    speakers: [{ key: "spin-waves-guest", name: "Spin Waves", tagline: "", imageUrl: "https://example.com/a.jpg", dlogosSlug: null, xHandle: null, lanes: [], categories: [] }],
    cards: [{ speakerKey: "spin-waves-guest", showKey: show.key, verdict: "great_pick", headline: "h", line: "why", sources: [], existing: null }],
  });
  const old = await oldSpinPool(demo);
  assert.equal((old as { testPool: boolean }).testPool, false, "the pool's own database");
  assert.equal((old as { generated: { cards: unknown[] } }).generated.cards.length, 1, "the top-up is served");

  await expectWaves("/spin (the pool's own database)", route.spin, "Arena", SPIN_SOURCE);
  assert.equal(await spinPoolBytes(), JSON.stringify(old));
});
