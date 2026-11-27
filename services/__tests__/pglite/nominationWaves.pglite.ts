// WAVES PER REQUEST on the nomination page. The route's real server render (`_render.ts`): the root
// and app layouts (the shell), the page (every region, section, live and viewer hole) and
// `generateMetadata` beside them, for an uncached first visit (every `"use cache"` read runs), over
// the live client (node-postgres, the pool at the transaction pooler's size) against the demo
// database on the wire (`_wire.ts`, 500 ms per round trip). A wave is one sequential round trip on
// the request's critical path (`assignWaves`); the statements per wave run side by side. Two pairs
// (the content-rich one, and one whose show takes pledges, so the cause and saving reads run),
// signed out and signed in. Prints each wave's statements with the app frames that sent them.
// `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb, KEEP_OPEN, poolOptions, type Db } from "@/db/client";
import { FIXTURES } from "@/mocks/demo/fixtures";
import { identityToken } from "@/utils/serverIdentity";
import { formatWaves, serveOverTcp, sqlSentBy, traceCallers, type ServedPglite, type WaveReport } from "./_wire";
import { asRoot, installServerRender, renderPath, renderRequest, type RenderOutcome } from "./_render";

/**
 * The most waves an uncached first visit may take by the code's own awaits, either pair: TWO, signed in or
 * out (docs/playbooks/services.md §4, "Two waves": the entity statement first, every other read once it has
 * settled, keyed by the route's slugs). Signed in, the Shape section's viewer read (its rows with the
 * viewer's own votes), whose hole renders inside the section, is started by the viewer model in wave 2
 * (`startShapeViewerPage`), not by the hole after the section pages statement (a third wave).
 * History: 4 / 9 (content-rich / pledge pair) before e9433afc6; 4 / 7 after 0332889bb; 1 (2 signed in)
 * from the one-wave rule until 2026-10-22.
 */
const MAX_WAVES = { signedOut: 2, signedIn: 2 } as const;
/**
 * The page's own statements per wave on a WARM server (the root layout's reads and the page's
 * instance-wide ones cached, `INSTANCE_WIDE`), each within the connections a warm server keeps open
 * (`KEEP_OPEN`). Wave 1, the top: the entity statement (and the viewer's with a session: the nav's bolt,
 * the star). Wave 2: content, section pages, live, activity; signed in, Shape's viewer read.
 * Before 2026-10-22: one wave of 5 (6 signed in, then Shape's viewer read alone); 10 / 11 before the
 * entity and section pages folds.
 */
const PAGE_WAVES = { signedOut: [1, 4], signedIn: [2, 5] } as const;
/**
 * The page's reads that no pair keys, cached instance-wide after any page's first visit, so a warm server
 * does not send them: the pledge saving switch (`getPledgeGating`) and "You Might Also Enjoy"
 * (`pageRecentlyVotedNominations`).
 */
const INSTANCE_WIDE = [/from "app_configs" where "app_configs"\."key" in \(/, /^\s*with scan as/];
/** Each round trip; long enough that PGlite (one statement at a time) answers a whole wave within it. */
const LATENCY_MS = 500;

type Row = Record<string, any>;
type Pair = { name: string; podcastSlug: string; nomineeSlug: string; viewerCookie: string };
type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };

let served: ServedPglite;
let callerOf: (sql: string) => string | null;
let pool: Pool & { options: { max: number } };
/** The Next app's pool size (the transaction pooler's), not the local URL's. */
const APP_POOL = poolOptions("postgres://u@pooler.test:6543/postgres").max;
let route: { root: Module; app: Module; page: Module };
const pairs: Pair[] = [];
/** The root and app layouts' statements (W's), by SQL text: from a render of the layouts alone. */
const layoutSql = new Set<string>();
/** The top of the page's statements (wave 1), by SQL text: the entity's and the viewer's, each read alone. */
const topSql = new Set<string>();
/** Each pair's signed-in visitor. */
const viewers = new Map<Pair, { id: string; email: string }>();

/** A signer of the pair with an address (the signed-in visitor), as the identity cookie. */
async function signerCookie(demo: Db, podcastId: string, nomineeProfileId: string): Promise<string> {
  const signer = await signerOf(demo, podcastId, nomineeProfileId);
  return `dlogos_user=${encodeURIComponent(identityToken({ ...signer, x_handle: null }))}`;
}

/** That signer's profile id and address. */
async function signerOf(demo: Db, podcastId: string, nomineeProfileId: string): Promise<{ id: string; email: string }> {
  const { rows } = (await demo.execute(sql`
    select signer_id, email from nomination_signatures
    where podcast_id = ${podcastId} and nominee_profile_id = ${nomineeProfileId} and signer_id is not null and email is not null
    order by created_at limit 1`)) as unknown as { rows: Array<{ signer_id: string; email: string }> };
  assert.ok(rows[0], "the pair has a signer with an address");
  return { id: rows[0].signer_id, email: rows[0].email };
}

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "nomination-waves-test";
  pool = ((await getDb()) as unknown as { $client: Pool & { options: { max: number } } }).$client;
  // Each statement's sender: the route root and the last three server components rendering it.
  callerOf = traceCallers(pool, () => {
    const path = renderPath();
    return path.length ? [path[0], ...(path.length > 4 ? ["…"] : []), ...path.slice(Math.max(1, path.length - 3))].join(">") : null;
  });

  const fx = FIXTURES as Record<string, Row[]>;
  const meta = fx.podcast_nomination_metadata[0];
  const slugOf = (table: string, id: string) => fx[table].find((r) => r.id === id)!.slug as string;
  pairs.push({
    name: "content-rich pair",
    podcastSlug: slugOf("podcasts", meta.podcast_id),
    nomineeSlug: slugOf("profiles", meta.nominee_profile_id),
    viewerCookie: await signerCookie(demo, meta.podcast_id, meta.nominee_profile_id),
  });
  viewers.set(pairs[0], await signerOf(demo, meta.podcast_id, meta.nominee_profile_id));
  const { rows } = (await demo.execute(sql`
    select p.id as podcast_id, p.slug as podcast_slug, n.id as nominee_id, n.slug as nominee_slug
    from nomination_signatures s join podcasts p on p.id = s.podcast_id join profiles n on n.id = s.nominee_profile_id
    where (p.page_config ->> 'pledge_enabled')::boolean and n.slug is not null and s.signer_id is not null and s.email is not null
    group by 1, 2, 3, 4 order by count(*) desc, 2, 4 limit 1`)) as unknown as { rows: Row[] };
  assert.ok(rows[0], "the demo has a pair on a show that takes pledges");
  if (rows[0].podcast_slug !== pairs[0].podcastSlug || rows[0].nominee_slug !== pairs[0].nomineeSlug) {
    pairs.push({ name: "pledge pair", podcastSlug: rows[0].podcast_slug, nomineeSlug: rows[0].nominee_slug, viewerCookie: await signerCookie(demo, rows[0].podcast_id, rows[0].nominee_id) });
    viewers.set(pairs[1], await signerOf(demo, rows[0].podcast_id, rows[0].nominee_id));
  }

  installServerRender();
  const loaders = require("@/app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/loaders");
  for (const pair of pairs) {
    const viewer = viewers.get(pair)!;
    await sqlSentBy(
      served,
      [() => loaders.loadNominationEntity(pair.podcastSlug, pair.nomineeSlug), () => loaders.loadNominationViewer(pair.podcastSlug, pair.nomineeSlug, viewer.id, viewer.email)],
      topSql,
    );
  }
  // Loaded after the render hooks, so the route sees them.
  route = {
    root: require("@/app/layout"),
    app: require("@/app/(app)/layout"),
    page: require("@/app/(app)/podcasts/[slug]/guests/[xHandle]/page"),
  };
  // One unmeasured visit per pair, signed in (every hole): the modules a render requires lazily are
  // compiled here, not while a measured wave's answers wait on a blocked event loop. Nothing carries
  // over to the measured visits (each request has its own cache, and every "use cache" read runs).
  for (const pair of pairs) await firstVisit(pair, pair.viewerCookie, APP_POOL);
  // The layouts alone, signed out and in: what they send, so a visit's statements split into theirs and the page's.
  for (const cookie of ["", pairs[0].viewerCookie]) {
    const params = Promise.resolve({ slug: pairs[0].podcastSlug, xHandle: pairs[0].nomineeSlug });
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

/** One first visit to the pair's URL, as Next renders it for a browser: the layouts around the page, the metadata beside them. */
async function firstVisit(pair: Pair, cookie: string, poolSize: number): Promise<{ result: RenderOutcome; lateMs: number } & WaveReport> {
  pool.options.max = poolSize;
  const props = { params: Promise.resolve({ slug: pair.podcastSlug, xHandle: pair.nomineeSlug }), searchParams: Promise.resolve({}) };
  const tree = createElement(route.root.default, { params: props.params }, createElement(route.app.default, { params: props.params }, createElement(route.page.default, props)));
  const log = console.log;
  console.log = () => undefined; // the loaders' per-query timing lines
  try {
    return await served.record(() => renderRequest({ cookie }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)]));
  } finally {
    console.log = log;
  }
}

/**
 * A visit whose answers all came back within half their round trip: its waves are exact. A loaded
 * machine (a CI runner, a full parallel run) can hold PGlite or the event loop past that, and then a
 * statement sent after a late answer may count a wave later than it is; so a late visit is measured
 * again, up to `ATTEMPTS` times, and only an exact one is counted. The wave budget itself is never
 * relaxed: a visit that stays late fails the guard below.
 */
const ATTEMPTS = 3;
async function exactVisit(pair: Pair, cookie: string, poolSize: number) {
  let visit!: Awaited<ReturnType<typeof firstVisit>>;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    // A pool of ten only from no open connections (the unbounded run's linger until their idle timeout).
    if (poolSize === APP_POOL) while (pool.totalCount > 0) await new Promise((r) => setTimeout(r, 250));
    visit = await firstVisit(pair, cookie, poolSize);
    if (visit.lateMs < LATENCY_MS / 2) return visit;
    console.info(`[waves] attempt ${attempt}: an answer came back ${visit.lateMs.toFixed(0)} ms late (machine load); measuring again`);
  }
  return visit;
}

/**
 * The visit twice: with a pool too large to queue anything, its waves are the code's own chain of
 * awaits (what the budget holds); with the app's pool of ten, a wave holds at most ten statements, so
 * a wider first wave spills into the next (what a request pays on the pooler).
 */
async function check(pair: Pair, signedIn: boolean) {
  const name = `${pair.name} (/podcasts/${pair.podcastSlug}/guests/${pair.nomineeSlug}), signed ${signedIn ? "in" : "out"}`;
  const cookie = signedIn ? pair.viewerCookie : "";
  const pooled = await exactVisit(pair, cookie, APP_POOL);
  const chain = await exactVisit(pair, cookie, 100);
  console.info(`[waves] ${name}: ${chain.result.components} server components`);
  console.info(`[waves] by the code's awaits (no pool limit): ${formatWaves(chain, { callerOf })}`);
  console.info(`[waves] on the app's pool of ${APP_POOL}: ${pooled.waves} wave(s), [${pooled.perWave.join(", ")}] per wave`);
  for (const visit of [chain, pooled]) {
    assert.deepEqual(
      visit.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
      [],
      "no region failed",
    );
    assert.deepEqual(visit.result.signals, [], "the pair renders (no notFound / redirect)");
    assert.ok(visit.statements.length > 0, "the render read the database over the wire");
    assert.ok(visit.lateMs < LATENCY_MS / 2, `every answer within its round trip in one of ${ATTEMPTS} attempts (late by ${visit.lateMs.toFixed(0)} ms): the waves are exact`);
  }
  const budget = MAX_WAVES[signedIn ? "signedIn" : "signedOut"];
  assert.ok(chain.waves <= budget, `${name}: ${chain.waves} waves, at most ${budget}`);

  // Each wave split: the layouts' statements, the page's instance-wide ones, and the page's own.
  const first = chain.statements.filter((st) => st.wave === 1);
  const layouts = first.filter((st) => layoutSql.has(st.sql));
  const instanceWideOf = (wave: number) => chain.statements.filter((st) => st.wave === wave && !layoutSql.has(st.sql) && INSTANCE_WIDE.some((re) => re.test(st.sql)));
  const ownOf = (wave: number) => chain.statements.filter((st) => st.wave === wave && !layoutSql.has(st.sql) && !INSTANCE_WIDE.some((re) => re.test(st.sql)));
  const own = Array.from({ length: chain.waves }, (_, i) => ownOf(i + 1));
  console.info(`[waves] first wave: ${first.length} statements = layouts ${layouts.length} + the page's own ${own[0].length}; the page's own per wave: [${own.map((w) => w.length).join(", ")}], its instance-wide in wave 2: ${instanceWideOf(2).length}`);
  const expected = PAGE_WAVES[signedIn ? "signedIn" : "signedOut"];
  assert.deepEqual(own.map((w) => w.length), [...expected], `${name}: the page's own statements per wave`);
  assert.deepEqual(own[0].filter((st) => !topSql.has(st.sql)).map((st) => st.sql.slice(0, 90)), [], `${name}: wave 1 holds only the top's statements (the entity, the viewer's)`);
  assert.equal(instanceWideOf(1).length, 0, `${name}: the instance-wide reads wait for wave 2`);
  assert.ok(first.some((st) => topSql.has(st.sql)), `${name}: the entity statement is in wave 1`);
  own.forEach((wave, i) => assert.ok(wave.length <= KEEP_OPEN, `${name}: a warm server's wave ${i + 1} (${wave.length}) fits the ${KEEP_OPEN} connections it keeps open`));
}

for (const signedIn of [false, true]) {
  test(`an uncached first visit, signed ${signedIn ? "in" : "out"}: within each pair's wave budget`, async () => {
    for (const pair of pairs) await check(pair, signedIn);
  });
}
