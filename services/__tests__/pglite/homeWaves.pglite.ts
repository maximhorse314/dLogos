// WAVES PER REQUEST on /home, the signed-in fan's dashboard. The route's real server render (`_render.ts`):
// the root and app layouts and the page, whose viewer holes (the board, the suggestions band) read the
// session and render the fan's regions, for an uncached first visit (every `"use cache"` read runs), over
// the live client (node-postgres, the pool at the transaction pooler's size) against the demo database
// on the wire (`_wire.ts`, 500 ms per round trip). A wave is one sequential round trip on the request's
// critical path (`assignWaves`). The demo fan (Maya: two favourites on one show, too few nominations to fill
// the suggestions band, so it needs the trending top-up) and a fan whose show fills the band (`FULL`). Prints
// each wave's statements with the app frames that sent them. `npm run test:pglite`.
import { after, before, test } from "node:test";
import { createElement } from "react";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb, KEEP_OPEN, poolOptions } from "@/db/client";
import { IDS } from "@/mocks/demo/fixtures/ids";
import { identityToken } from "@/utils/serverIdentity";
import { formatWaves, serveOverTcp, sqlSentBy, traceCallers, type ServedPglite, type WaveReport } from "./_wire";
import { asRoot, installServerRender, renderPath, renderRequest, type RenderOutcome } from "./_render";

/**
 * The waves an uncached answer takes by the code's own awaits (docs/playbooks/services.md §4, "Two
 * waves"): TWO for every fan. Wave 1, the top: the board. Wave 2, once it has settled (`startHomeReads`):
 * the suggestions, the site's updates and the trending deck, started for every fan (cached instance-wide,
 * so a warm server never sends it; the band uses it only when the suggestions fall short). History: 5
 * before perf/home-data-path; 1 for every fan with the trending deck started in the first wave
 * (perf/home-data-path); 1, then 2 with trending after the suggestions, until 2026-10-22.
 */
const WAVES = { topUp: 2, full: 2 } as const;
/**
 * The dashboard's own statements per wave on a WARM server (the layouts' and the site-wide reads cached
 * instance-wide, `instanceWideSql`): the board (wave 1), the suggestions (wave 2).
 */
const OWN_WAVES = [1, 1] as const;
const LATENCY_MS = 500;

type Module = Record<string, (...args: any[]) => any>;

let served: ServedPglite;
let callerOf: (sql: string) => string | null;
let pool: Pool & { options: { max: number } };
const APP_POOL = poolOptions("postgres://u@pooler.test:6543/postgres").max;
let route: { root: Module; app: Module; page: Module };
let loaders: Module;
let cookie = "";
let fullCookie = "";
/** The layouts' and the site-wide reads' statements (updates, trending), by SQL text: cached for every viewer on a warm server. */
const instanceWideSql = new Set<string>();
/** The trending deck's statements, by SQL text. */
const trendingSql = new Set<string>();
/** The board's statement (wave 1, the top), by SQL text. */
const boardSql = new Set<string>();

/** A fan whose one favourite show holds nine nominations, so the band never needs the trending top-up. */
const FULL = { id: "d3000000-0000-4000-8000-0000000b0001", email: "full.band@example.com" };
const NOMINEES = [IDS.profCarmack, IDS.profAltman, IDS.profRogan, IDS.profJensen, IDS.profPeterson, IDS.profCuban, IDS.profObama, IDS.profLebron, IDS.profTyson];

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "home-waves-test";
  pool = ((await getDb()) as unknown as { $client: Pool & { options: { max: number } } }).$client;
  callerOf = traceCallers(pool, () => {
    const path = renderPath();
    return path.length ? [path[0], ...(path.length > 4 ? ["…"] : []), ...path.slice(Math.max(1, path.length - 3))].join(">") : null;
  });
  const { rows } = await (demo as unknown as { $client: PGlite }).$client.query<{ email: string }>("select email from profiles where id = $1", [IDS.voterMaya]);
  assert.ok(rows[0]?.email, "the demo fan has an address");
  cookie = `dlogos_user=${encodeURIComponent(identityToken({ id: IDS.voterMaya, email: rows[0].email, x_handle: null }))}`;
  const client = (demo as unknown as { $client: PGlite }).$client;
  await client.query("insert into profiles (id, slug, first_name, email, profile_type) values ($1, 'full-band-fan', 'Fay', $2, 'user')", [FULL.id, FULL.email]);
  for (let i = 0; i < NOMINEES.length; i++) {
    await client.query(
      "insert into nomination_signatures (podcast_id, nominee_profile_id, first_name, email, is_public, invite_code) values ($1, $2, 'Fay', $3, true, $4)",
      [IDS.podcastHubermanLab, NOMINEES[i], `full${i}@example.com`, `full${i}`],
    );
  }
  await client.query("insert into nomination_favorites (profile_id, podcast_id, nominee_profile_id) values ($1, $2, $3)", [FULL.id, IDS.podcastHubermanLab, IDS.profPeterson]);
  fullCookie = `dlogos_user=${encodeURIComponent(identityToken({ id: FULL.id, email: FULL.email, x_handle: null }))}`;

  installServerRender();
  route = { root: require("@/app/layout"), app: require("@/app/(app)/layout"), page: require("@/app/(app)/home/page") };
  loaders = require("@/app/(app)/home/_lib/loaders");
  // The layouts and the site-wide reads alone (outside a render `cache()` runs them afresh): what a warm server has cached.
  const params = Promise.resolve({});
  const layouts = createElement(route.root.default, { params }, createElement(route.app.default, { params }, null));
  const log = console.log;
  console.log = () => undefined;
  try {
    for (const read of [() => layouts, loaders.loadUpdates, loaders.loadTrending]) {
      const { statements } = await served.record(() => renderRequest({ cookie }, () => [read()]));
      for (const st of statements) instanceWideSql.add(st.sql);
      if (read === loaders.loadTrending) for (const st of statements) trendingSql.add(st.sql);
    }
  } finally {
    console.log = log;
  }
  await sqlSentBy(served, [() => loaders.loadBoardBundle(IDS.voterMaya, rows[0].email, null)], boardSql);
  // One unmeasured answer: the modules a render requires lazily are compiled here.
  await answer(APP_POOL);
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

/** One first visit to /home, signed in, as Next renders it for a browser: the layouts around the page. */
async function answer(poolSize: number, as = cookie): Promise<{ result: RenderOutcome; lateMs: number } & WaveReport> {
  pool.options.max = poolSize;
  const log = console.log;
  console.log = () => undefined;
  try {
    const params = Promise.resolve({});
    const tree = createElement(route.root.default, { params }, createElement(route.app.default, { params }, createElement(route.page.default, {})));
    return await served.record(() => renderRequest({ cookie: as }, () => [asRoot("page", () => tree)]));
  } finally {
    console.log = log;
  }
}

const ATTEMPTS = 3;
async function exactAnswer(poolSize: number, as = cookie) {
  let visit!: Awaited<ReturnType<typeof answer>>;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (poolSize === APP_POOL) while (pool.totalCount > 0) await new Promise((r) => setTimeout(r, 250));
    visit = await answer(poolSize, as);
    if (visit.lateMs < LATENCY_MS / 2) return visit;
    console.info(`[waves] attempt ${attempt}: an answer came back ${visit.lateMs.toFixed(0)} ms late (machine load); measuring again`);
  }
  return visit;
}

function assertRendered(visit: Awaited<ReturnType<typeof answer>>) {
  assert.deepEqual(
    visit.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
    [],
    "no region failed",
  );
  assert.deepEqual(visit.result.signals, [], "the dashboard renders (no redirect)");
  assert.ok(visit.lateMs < LATENCY_MS / 2, `every answer within its round trip in one of ${ATTEMPTS} attempts (late by ${visit.lateMs.toFixed(0)} ms)`);
}

/** The dashboard's own statements per wave (the layouts' and the site-wide left out). */
const ownPerWave = (visit: Awaited<ReturnType<typeof answer>>) =>
  Array.from({ length: visit.waves }, (_, i) => visit.statements.filter((st) => st.wave === i + 1 && !instanceWideSql.has(st.sql)));

/** Wave 2 holds the trending deck, started beside the suggestions (never after them). */
function assertTrendingInWave2(visit: Awaited<ReturnType<typeof answer>>) {
  const trending = visit.statements.filter((st) => trendingSql.has(st.sql));
  assert.ok(trending.length > 0 && trending.every((st) => st.wave === 2), `the trending deck is in wave 2 (waves ${trending.map((st) => st.wave).join(", ")})`);
}

test("an uncached first visit, a fan who needs the top-up: the board, then the suggestions, the updates and trending", async () => {
  const pooled = await exactAnswer(APP_POOL);
  const chain = await exactAnswer(100);
  console.info(`[waves] /home (Maya): ${chain.result.components} server components`);
  console.info(`[waves] by the code's awaits (no pool limit): ${formatWaves(chain, { callerOf })}`);
  console.info(`[waves] on the app's pool of ${APP_POOL}: ${pooled.waves} wave(s), [${pooled.perWave.join(", ")}] per wave`);
  for (const visit of [chain, pooled]) assertRendered(visit);
  assert.equal(chain.waves, WAVES.topUp, `${chain.waves} waves, expected ${WAVES.topUp}`);
  const first = chain.statements.filter((st) => st.wave === 1);
  const own = ownPerWave(chain);
  console.info(`[waves] first wave: ${first.length} statements = layouts ${first.length - own[0].length} + the dashboard's own ${own[0].length}; the dashboard's own per wave: [${own.map((w) => w.length).join(", ")}]`);
  assert.deepEqual(own.map((w) => w.length), [...OWN_WAVES], "the dashboard's own statements per wave");
  assert.ok(own[0].every((st) => boardSql.has(st.sql)), "wave 1 holds only the top's statement (the board)");
  own.forEach((wave, i) => assert.ok(wave.length <= KEEP_OPEN, `a warm server's wave ${i + 1} (${wave.length}) fits the ${KEEP_OPEN} connections it keeps open`));
  assertTrendingInWave2(chain);
});

test("an uncached first visit, a fan whose show fills the band: two waves, trending read in wave 2 but not shown", async () => {
  const visit = await exactAnswer(100, fullCookie);
  console.info(`[waves] by the code's awaits (the full fan): ${formatWaves(visit, { callerOf })}`);
  assertRendered(visit);
  assert.equal(visit.waves, WAVES.full, `${visit.waves} waves, expected ${WAVES.full}`);
  assertTrendingInWave2(visit);
  assert.deepEqual(ownPerWave(visit).map((w) => w.length), [...OWN_WAVES], "the dashboard's own two statements: the board, then the suggestions");
});
