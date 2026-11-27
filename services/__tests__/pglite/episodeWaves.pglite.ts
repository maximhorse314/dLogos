// WAVES PER REQUEST on the episode page. The route's real server render (`_render.ts`): the root and
// app layouts, the page (every region, section, live and viewer hole) and `generateMetadata` beside
// them, for an uncached first visit (every `"use cache"` read runs), over the live client
// (node-postgres, the pool at the transaction pooler's size) against the demo database on the wire
// (`_wire.ts`, 500 ms per round trip). A wave is one sequential round trip on the request's critical
// path (`assignWaves`). The demo episode (JRE, Carmack) with seeded engagement (`_episodeSeed.ts`),
// signed out and signed in. Prints each wave's statements with the app frames that sent them.
// `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb, KEEP_OPEN, poolOptions } from "@/db/client";
import { formatWaves, serveOverTcp, sqlSentBy, traceCallers, type ServedPglite, type WaveReport } from "./_wire";
import { asRoot, installServerRender, renderPath, renderRequest, type RenderOutcome } from "./_render";
import { seedEpisodeEngagement, type EpisodeSeed } from "./_episodeSeed";

/**
 * The most waves an uncached first visit may take by the code's own awaits: TWO, signed in or out
 * (docs/playbooks/services.md §4, "Two waves"). Wave 1, the top of the page: the gate, and signed in the
 * viewer's one statement, which starts at the click host's viewer slot beside the gate (it paints the
 * nav's star and the hero's saves). Wave 2, once the gate has settled: every other read, keyed by the
 * route's two slugs (none waits for the gate's ids). History (develop c5fd003dc): 3 signed out, 6 signed
 * in; 1 and 2 until 2026-10-21 (every viewer slot sat under the gate); 1 and 1 until 2026-10-22.
 */
const MAX_WAVES = { signedOut: 2, signedIn: 2 } as const;
/**
 * The page's own statements per wave on a warm server (the root layout's reads cached instance-wide),
 * each within the connections a warm server keeps open (`KEEP_OPEN`, docs/playbooks/services.md §4).
 * Wave 1: the gate (and the viewer's, signed in). Wave 2: the episode's content, the show's onward lists
 * (content) and the live counts. History: develop c5fd003dc sent 1 gate statement in the first wave and
 * 16 more in the later ones (24 signed in); one wave of 4 (5 signed in) until 2026-10-22.
 */
const PAGE_WAVES = { signedOut: [1, 3], signedIn: [2, 3] } as const;
/** Each round trip; long enough that PGlite (one statement at a time) answers a whole wave within it. */
const LATENCY_MS = 500;
/** Report only (no assertion): print the waves without failing, to measure a base branch. */
const REPORT_ONLY = process.env.EPISODE_WAVES_REPORT === "1";

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };

let served: ServedPglite;
/** The top of the page's statements (wave 1), by SQL text: the gate's and the viewer's, each read alone. */
const topSql = new Set<string>();
let callerOf: (sql: string) => string | null;
let pool: Pool & { options: { max: number } };
/** The Next app's pool size (the transaction pooler's), not the local URL's. */
const APP_POOL = poolOptions("postgres://u@pooler.test:6543/postgres").max;
let route: { root: Module; app: Module; page: Module };
let seed: EpisodeSeed;
/** The root and app layouts' statements, by SQL text: from a render of the layouts alone. */
const layoutSql = new Set<string>();

before(async () => {
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "episode-waves-test";
  const demo = await getDemoDb();
  seed = await seedEpisodeEngagement(demo);
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  pool = ((await getDb()) as unknown as { $client: Pool & { options: { max: number } } }).$client;
  callerOf = traceCallers(pool, () => {
    const path = renderPath();
    return path.length ? [path[0], ...(path.length > 4 ? ["…"] : []), ...path.slice(Math.max(1, path.length - 3))].join(">") : null;
  });

  installServerRender();
  const loaders = require("@/app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/loaders");
  await sqlSentBy(served, [() => loaders.loadEpisodeEntity(seed.podcastSlug, seed.episodeSlug), () => loaders.loadEpisodeViewer(seed.podcastSlug, seed.episodeSlug, seed.viewer.profileId)], topSql);
  route = {
    root: require("@/app/layout"),
    app: require("@/app/(app)/layout"),
    page: require("@/app/(app)/podcasts/[slug]/episodes/[episodeSlug]/page"),
  };
  // One unmeasured visit, signed in (every hole): the lazily required modules compile here.
  await firstVisit(seed.viewer.cookie, APP_POOL);
  for (const cookie of ["", seed.viewer.cookie]) {
    const params = Promise.resolve({ slug: seed.podcastSlug, episodeSlug: seed.episodeSlug });
    const layouts = createElement(route.root.default, { params }, createElement(route.app.default, { params }, null));
    const log = console.log;
    console.log = () => undefined;
    try {
      const { statements } = await served.record(() => renderRequest({ cookie }, () => [asRoot("layouts", () => layouts)]));
      for (const st of statements) layoutSql.add(st.sql);
    } finally {
      console.log = log;
    }
  }
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

/** One first visit, as Next renders it for a browser: the layouts around the page, the metadata beside them. */
async function firstVisit(cookie: string, poolSize: number): Promise<{ result: RenderOutcome; lateMs: number } & WaveReport> {
  pool.options.max = poolSize;
  const props = { params: Promise.resolve({ slug: seed.podcastSlug, episodeSlug: seed.episodeSlug }), searchParams: Promise.resolve({}) };
  const tree = createElement(route.root.default, { params: props.params }, createElement(route.app.default, { params: props.params }, createElement(route.page.default, props)));
  const log = console.log;
  console.log = () => undefined; // the loaders' per-query timing lines
  try {
    return await served.record(() => renderRequest({ cookie }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)]));
  } finally {
    console.log = log;
  }
}

/** A visit whose answers all came back within half their round trip (exact waves); a late one is measured again. */
const ATTEMPTS = 3;
async function exactVisit(cookie: string, poolSize: number) {
  let visit!: Awaited<ReturnType<typeof firstVisit>>;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (poolSize === APP_POOL) while (pool.totalCount > 0) await new Promise((r) => setTimeout(r, 250));
    visit = await firstVisit(cookie, poolSize);
    if (visit.lateMs < LATENCY_MS / 2) return visit;
    console.info(`[waves] attempt ${attempt}: an answer came back ${visit.lateMs.toFixed(0)} ms late (machine load); measuring again`);
  }
  return visit;
}

async function check(signedIn: boolean) {
  const name = `/podcasts/${seed.podcastSlug}/episodes/${seed.episodeSlug}, signed ${signedIn ? "in" : "out"}`;
  const cookie = signedIn ? seed.viewer.cookie : "";
  const pooled = await exactVisit(cookie, APP_POOL);
  const chain = await exactVisit(cookie, 100);
  console.info(`[waves] ${name}: ${chain.result.components} server components`);
  console.info(`[waves] by the code's awaits (no pool limit): ${formatWaves(chain, { callerOf })}`);
  console.info(`[waves] on the app's pool of ${APP_POOL}: ${pooled.waves} wave(s), [${pooled.perWave.join(", ")}] per wave`);
  const first = chain.statements.filter((st) => st.wave === 1);
  const layouts = first.filter((st) => layoutSql.has(st.sql));
  const own = Array.from({ length: chain.waves }, (_, i) => chain.statements.filter((st) => st.wave === i + 1 && !layoutSql.has(st.sql)));
  console.info(`[waves] first wave: ${first.length} statements = layouts ${layouts.length} + the page's own ${own[0]?.length ?? 0}; the page's own per wave: [${own.map((w) => w.length).join(", ")}]`);
  if (REPORT_ONLY) return;
  for (const visit of [chain, pooled]) {
    assert.deepEqual(
      visit.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
      [],
      "no region failed",
    );
    assert.deepEqual(visit.result.signals, [], "the episode renders (no notFound / redirect)");
    assert.ok(visit.lateMs < LATENCY_MS / 2, `every answer within its round trip in one of ${ATTEMPTS} attempts (late by ${visit.lateMs.toFixed(0)} ms)`);
  }
  const budget = MAX_WAVES[signedIn ? "signedIn" : "signedOut"];
  assert.ok(chain.waves <= budget, `${name}: ${chain.waves} waves, at most ${budget}`);
  const expected = PAGE_WAVES[signedIn ? "signedIn" : "signedOut"];
  assert.deepEqual(own.map((w) => w.length), [...expected], `${name}: the page's own statements per wave`);
  assert.deepEqual(own[0].filter((st) => !topSql.has(st.sql)).map((st) => st.sql.slice(0, 90)), [], `${name}: wave 1 holds only the top's statements (the gate, the viewer's)`);
  assert.ok(first.some((st) => topSql.has(st.sql)), `${name}: the gate is in wave 1`);
  own.forEach((wave, i) => assert.ok(wave.length <= KEEP_OPEN, `${name}: a warm server's wave ${i + 1} (${wave.length}) fits the ${KEEP_OPEN} connections it keeps open`));
}

for (const signedIn of [false, true]) {
  test(`an uncached first visit, signed ${signedIn ? "in" : "out"}: within the wave budget`, async () => {
    await check(signedIn);
  });
}
