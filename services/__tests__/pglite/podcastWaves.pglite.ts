// WAVES PER REQUEST on the podcast page. The route's real server render (`_render.ts`): the root and
// app layouts (the shell), the page (every region, section, live and viewer hole) and
// `generateMetadata` beside them, for an uncached first visit (every `"use cache"` read runs), over
// the live client (node-postgres, the pool at the transaction pooler's size) against the demo
// database on the wire (`_wire.ts`, 500 ms per round trip). A wave is one sequential round trip on
// the request's critical path (`assignWaves`); the statements per wave run side by side. Two shows
// (the one with the most signatures, and one that takes pledges, so the pledge line reads), signed
// out and signed in. Prints each wave's statements with the app frames that sent them.
// `npm run test:pglite`. The nomination page's twin: `nominationWaves.pglite.ts`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb, KEEP_OPEN, poolOptions, type Db } from "@/db/client";
import { identityToken } from "@/utils/serverIdentity";
import { formatWaves, serveOverTcp, sqlSentBy, traceCallers, type ServedPglite, type WaveReport } from "./_wire";
import { asRoot, installServerRender, renderPath, renderRequest, type RenderOutcome } from "./_render";

/**
 * The most waves an uncached first visit may take by the code's own awaits, either show: TWO
 * (docs/playbooks/services.md §4, "Two waves"): the top of the page first (the entity statement; the
 * viewer's beside it), every other read once it has settled. Signed in, the Topics section's viewer read
 * (where the layout shows it; neither show here does) is started by the viewer model in wave 2
 * (`startShapeViewerPage`), not by its hole inside the section (which would make it a third).
 * Before perf/podcast-data-path (c5fd003dc): 7 waves, 35 statements signed out; 7 waves, 37 signed in.
 * One wave from then until 2026-10-22 (all six statements at once).
 */
const MAX_WAVES = { signedOut: 2, signedIn: 2 } as const;
/**
 * The page's own statements per wave on a WARM server (the root layout's reads cached), each within the
 * connections a warm server keeps open (`KEEP_OPEN`). Wave 1, the top: the entity (gate + og facts), and
 * the viewer's with a session (the star, the welcome). Wave 2: the board, the sections, the episodes
 * (content) and the live counts with the activity feed. Before 2026-10-22: one wave of 5 (6 signed in).
 */
const PAGE_WAVES = { signedOut: [1, 4], signedIn: [2, 4] } as const;
/**
 * The page's reads that no show keys and that run apart from its own statements: none (the hidden
 * pairs and Spin's pool lookup ride in the sections statement). Kept so a new one is counted apart.
 */
const INSTANCE_WIDE: RegExp[] = [];
/** Each round trip; long enough that PGlite (one statement at a time) answers a whole wave within it. */
const LATENCY_MS = 500;

type Row = Record<string, any>;
type Show = { name: string; slug: string; viewerCookie: string };
type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };

let served: ServedPglite;
let callerOf: (sql: string) => string | null;
let pool: Pool & { options: { max: number } };
/** The Next app's pool size (the transaction pooler's), not the local URL's. */
const APP_POOL = poolOptions("postgres://u@pooler.test:6543/postgres").max;
let route: { root: Module; app: Module; page: Module };
const shows: Show[] = [];
/** The top of the page's statements (wave 1), by SQL text: the entity's and the viewer's, each read alone. */
const topSql = new Set<string>();
/** The root and app layouts' statements, by SQL text: from a render of the layouts alone. */
const layoutSql = new Set<string>();

/** A signer on the show with an address (the signed-in visitor), as the identity cookie. */
async function signerCookie(demo: Db, podcastId: string): Promise<string> {
  return `dlogos_user=${encodeURIComponent(identityToken(await signerOf(demo, podcastId)))}`;
}

/** That signer's identity. */
async function signerOf(demo: Db, podcastId: string): Promise<{ id: string; email: string; x_handle: null }> {
  const { rows } = (await demo.execute(sql`
    select signer_id, email from nomination_signatures
    where podcast_id = ${podcastId} and signer_id is not null and email is not null
    order by created_at limit 1`)) as unknown as { rows: Array<{ signer_id: string; email: string }> };
  assert.ok(rows[0], "the show has a signer with an address");
  return { id: rows[0].signer_id, email: rows[0].email, x_handle: null };
}

/** The demo's show with the most signatures (optionally only those that take pledges). */
async function busiestShow(demo: Db, pledges: boolean): Promise<Row | undefined> {
  const { rows } = (await demo.execute(sql`
    select p.id, p.slug from nomination_signatures s join podcasts p on p.id = s.podcast_id
    where p.slug is not null and s.signer_id is not null and s.email is not null
      ${pledges ? sql`and (p.page_config ->> 'pledge_enabled')::boolean` : sql``}
    group by 1, 2 order by count(*) desc, 2 limit 1`)) as unknown as { rows: Row[] };
  return rows[0];
}

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "podcast-waves-test";
  pool = ((await getDb()) as unknown as { $client: Pool & { options: { max: number } } }).$client;
  // Each statement's sender: the route root and the last three server components rendering it.
  callerOf = traceCallers(pool, () => {
    const path = renderPath();
    return path.length ? [path[0], ...(path.length > 4 ? ["…"] : []), ...path.slice(Math.max(1, path.length - 3))].join(">") : null;
  });

  const busiest = await busiestShow(demo, false);
  assert.ok(busiest, "the demo has a show with signatures");
  shows.push({ name: "busiest show", slug: busiest.slug, viewerCookie: await signerCookie(demo, busiest.id) });
  const pledging = await busiestShow(demo, true);
  if (pledging && pledging.slug !== busiest.slug) shows.push({ name: "pledge show", slug: pledging.slug, viewerCookie: await signerCookie(demo, pledging.id) });

  installServerRender();
  const loaders = require("@/app/(app)/podcasts/[slug]/_lib/loaders");
  const bundles = require("@/app/(app)/podcasts/[slug]/_lib/loaders/bundles");
  for (const show of [busiest, pledging].filter((s): s is Row => !!s)) {
    const viewer = await signerOf(demo, show.id);
    await sqlSentBy(served, [() => loaders.loadPodcastEntity(show.slug), () => bundles.loadPodcastViewer(show.slug, viewer.id, viewer.email)], topSql);
  }
  // Loaded after the render hooks, so the route sees them.
  route = {
    root: require("@/app/layout"),
    app: require("@/app/(app)/layout"),
    page: require("@/app/(app)/podcasts/[slug]/page"),
  };
  // One unmeasured visit per show, signed in (every hole): the modules a render requires lazily are
  // compiled here, not while a measured wave's answers wait on a blocked event loop.
  for (const show of shows) await firstVisit(show, show.viewerCookie, APP_POOL);
  // The layouts alone, signed out and in: what they send, so a visit's statements split into theirs and the page's.
  for (const cookie of ["", shows[0].viewerCookie]) {
    const params = Promise.resolve({ slug: shows[0].slug });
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

/** One first visit to the show's URL, as Next renders it for a browser: the layouts around the page, the metadata beside them. */
async function firstVisit(show: Show, cookie: string, poolSize: number): Promise<{ result: RenderOutcome; lateMs: number } & WaveReport> {
  pool.options.max = poolSize;
  const props = { params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve({}) };
  const tree = createElement(route.root.default, { params: props.params }, createElement(route.app.default, { params: props.params }, createElement(route.page.default, props)));
  const log = console.log;
  console.log = () => undefined; // the loaders' per-query timing lines
  try {
    return await served.record(() => renderRequest({ cookie }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)]));
  } finally {
    console.log = log;
  }
}

/** A visit whose answers all came back within half their round trip (its waves are exact), measured again up to `ATTEMPTS` times. */
const ATTEMPTS = 3;
async function exactVisit(show: Show, cookie: string, poolSize: number) {
  let visit!: Awaited<ReturnType<typeof firstVisit>>;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (poolSize === APP_POOL) while (pool.totalCount > 0) await new Promise((r) => setTimeout(r, 250));
    visit = await firstVisit(show, cookie, poolSize);
    if (visit.lateMs < LATENCY_MS / 2) return visit;
    console.info(`[waves] attempt ${attempt}: an answer came back ${visit.lateMs.toFixed(0)} ms late (machine load); measuring again`);
  }
  return visit;
}

/** The visit twice: with a pool too large to queue anything (the code's own chain), and with the app's pool of ten. */
async function check(show: Show, signedIn: boolean) {
  const name = `${show.name} (/podcasts/${show.slug}), signed ${signedIn ? "in" : "out"}`;
  const cookie = signedIn ? show.viewerCookie : "";
  const pooled = await exactVisit(show, cookie, APP_POOL);
  const chain = await exactVisit(show, cookie, 100);
  console.info(`[waves] ${name}: ${chain.result.components} server components`);
  console.info(`[waves] by the code's awaits (no pool limit): ${formatWaves(chain, { callerOf })}`);
  console.info(`[waves] on the app's pool of ${APP_POOL}: ${pooled.waves} wave(s), [${pooled.perWave.join(", ")}] per wave`);
  for (const visit of [chain, pooled]) {
    assert.deepEqual(
      visit.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
      [],
      "no region failed",
    );
    assert.deepEqual(visit.result.signals, [], "the show renders (no notFound / redirect)");
    assert.ok(visit.statements.length > 0, "the render read the database over the wire");
    assert.ok(visit.lateMs < LATENCY_MS / 2, `every answer within its round trip in one of ${ATTEMPTS} attempts (late by ${visit.lateMs.toFixed(0)} ms): the waves are exact`);
  }

  const first = chain.statements.filter((st) => st.wave === 1);
  const layouts = first.filter((st) => layoutSql.has(st.sql));
  const instanceWide = first.filter((st) => !layoutSql.has(st.sql) && INSTANCE_WIDE.some((re) => re.test(st.sql)));
  const ownOf = (wave: number) => chain.statements.filter((st) => st.wave === wave && !layoutSql.has(st.sql) && !INSTANCE_WIDE.some((re) => re.test(st.sql)));
  const own = [ownOf(1), ownOf(2)];
  console.info(`[waves] first wave: ${first.length} statements = layouts ${layouts.length} + the page's instance-wide ${instanceWide.length} + the page's own ${own[0].length}; its second: ${own[1].length}`);

  const budget = MAX_WAVES[signedIn ? "signedIn" : "signedOut"];
  assert.ok(chain.waves <= budget, `${name}: ${chain.waves} waves, at most ${budget}`);
  const expected = PAGE_WAVES[signedIn ? "signedIn" : "signedOut"];
  assert.deepEqual(own.map((w) => w.length), [...expected], `${name}: the page's own statements per wave`);
  assert.deepEqual(own[0].filter((st) => !topSql.has(st.sql)).map((st) => st.sql.slice(0, 90)), [], `${name}: wave 1 holds only the top's statements (the entity, the viewer's)`);
  assert.ok(chain.statements.some((st) => st.wave === 1 && topSql.has(st.sql)), `${name}: the entity statement is in wave 1`);
  own.forEach((wave, i) => assert.ok(wave.length <= KEEP_OPEN, `${name}: a warm server's wave ${i + 1} (${wave.length}) fits the ${KEEP_OPEN} connections it keeps open`));
}

for (const signedIn of [false, true]) {
  test(`an uncached first visit, signed ${signedIn ? "in" : "out"}: within each show's wave budget`, async () => {
    for (const show of shows) await check(show, signedIn);
  });
}
