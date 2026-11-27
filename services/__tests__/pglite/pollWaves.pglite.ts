// WAVES PER REQUEST on a poll's page (/polls/[slug]). The route's real server render (`_render.ts`): the
// root and app layouts (the shell), the page (every region, the live hole and the viewer hole) and
// `generateMetadata` beside them, for an uncached first visit (every `"use cache"` read runs), over the
// live client (node-postgres, the pool at the transaction pooler's size) against the demo database on
// the wire (`_wire.ts`, 500 ms per round trip). A wave is one sequential round trip on the request's
// critical path (`assignWaves`); the statements per wave run side by side. The demo's top poll (three
// related polls), signed out and signed in as a fan who voted on it. Prints each wave's statements with
// the app frames that sent them. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb, KEEP_OPEN, poolOptions } from "@/db/client";
import { DEMO_POLL_SLUGS } from "@/mocks/demo/fixtures/polls";
import { identityToken } from "@/utils/serverIdentity";
import { formatWaves, serveOverTcp, sqlSentBy, traceCallers, type ServedPglite, type WaveReport } from "./_wire";
import { asRoot, installServerRender, renderPath, renderRequest, type RenderOutcome } from "./_render";

/**
 * The most waves an uncached first visit may take by the code's own awaits: TWO, signed out and in
 * (docs/playbooks/services.md §4, "Two waves"). Every read of the page is keyed by the slug (the poll, its
 * related polls, the og chain's page facts, the live counts, the viewer's votes), so none waits for
 * another's answer. Wave 1, the top: the poll (the gate: the card with its saved counts) and, signed in,
 * the viewer's votes (the hole reads the session, a cookie, and starts its read at once: its marks paint
 * the card). Wave 2, once the gate has settled: the related polls, the og chain's page facts, the live
 * counts. One wave from the data-path rewrite until 2026-10-22.
 * History, measured with this test on develop a5b249f7f: 7 waves signed out, 8 signed in (13 and 14
 * statements): the poll's three statements in a row (row, options, faces), then the related polls' three
 * (keyed by the poll's subject) beside the head's og page (the poll's three again, then the CTA config),
 * then the live counts (two), then, signed in, the viewer's votes (the hole sat inside the live hole).
 */
const MAX_WAVES = { signedOut: 2, signedIn: 2 } as const;
/**
 * The page's own statements per wave on a WARM server (the root layout's reads cached), each within the
 * connections a warm server keeps open (`KEEP_OPEN`, docs/playbooks/services.md §4). Wave 1: the poll
 * (and the viewer's votes). Wave 2: the related polls, the live counts, the og chain's page facts (the poll
 * with the cards' CTA config in one statement). Before 2026-10-22: one wave of 4 (5 signed in).
 */
const PAGE_WAVES = { signedOut: [1, 3], signedIn: [2, 3] } as const;
/** The top of the page's statements (wave 1), by SQL text: the gate's and the viewer's, each read alone. */
const topSql = new Set<string>();
/** Each round trip; long enough that PGlite (one statement at a time) answers a whole wave within it. */
const LATENCY_MS = 500;

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };

let served: ServedPglite;
let callerOf: (sql: string) => string | null;
let pool: Pool & { options: { max: number } };
/** The Next app's pool size (the transaction pooler's), not the local URL's. */
const APP_POOL = poolOptions("postgres://u@pooler.test:6543/postgres").max;
let route: { root: Module; app: Module; page: Module };
let viewerCookie = "";
const SLUG = DEMO_POLL_SLUGS.top;
/** The root and app layouts' statements, by SQL text: from a render of the layouts alone. */
const layoutSql = new Set<string>();

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "poll-waves-test";
  pool = ((await getDb()) as unknown as { $client: Pool & { options: { max: number } } }).$client;
  callerOf = traceCallers(pool, () => {
    const path = renderPath();
    return path.length ? [path[0], ...(path.length > 4 ? ["…"] : []), ...path.slice(Math.max(1, path.length - 3))].join(">") : null;
  });

  // A signed-in fan who voted on the poll (their vote is the viewer hole's answer).
  const { rows } = (await demo.execute(sql`
    select p.id, p.email from poll_votes v join polls on polls.id = v.poll_id join profiles p on p.id = v.profile_id
    where polls.slug = ${SLUG} and p.email is not null order by p.id limit 1`)) as unknown as { rows: Array<{ id: string; email: string }> };
  assert.ok(rows[0], "a fan with an address voted on the demo's top poll");
  viewerCookie = `dlogos_user=${encodeURIComponent(identityToken({ id: rows[0].id, email: rows[0].email, x_handle: null }))}`;

  installServerRender();
  const loaders = require("@/app/(app)/polls/[slug]/_lib/loaders");
  await sqlSentBy(served, [() => loaders.loadPollGate(SLUG), () => loaders.loadViewerVotes(SLUG, rows[0].id)], topSql);
  route = { root: require("@/app/layout"), app: require("@/app/(app)/layout"), page: require("@/app/(app)/polls/[slug]/page") };
  // One unmeasured visit, signed in (every hole): the modules a render requires lazily are compiled here.
  await firstVisit(viewerCookie, APP_POOL);
  for (const cookie of ["", viewerCookie]) {
    const params = Promise.resolve({ slug: SLUG });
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
  const props = { params: Promise.resolve({ slug: SLUG }) };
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

for (const signedIn of [false, true]) {
  test(`an uncached first visit to a poll's page, signed ${signedIn ? "in" : "out"}: two waves, the poll first, the page's own waves within the kept connections`, async () => {
    const name = `/polls/${SLUG}, signed ${signedIn ? "in" : "out"}`;
    const cookie = signedIn ? viewerCookie : "";
    const pooled = await exactVisit(cookie, APP_POOL);
    const chain = await exactVisit(cookie, 100);
    console.info(`[waves] ${name}: ${chain.result.components} server components`);
    console.info(`[waves] by the code's awaits (no pool limit): ${formatWaves(chain, { callerOf })}`);
    console.info(`[waves] on the app's pool of ${APP_POOL}: ${pooled.waves} wave(s), [${pooled.perWave.join(", ")}] per wave`);
    for (const visit of [chain, pooled]) {
      assert.deepEqual(
        visit.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
        [],
        "no region failed",
      );
      assert.deepEqual(visit.result.signals, [], "the poll renders (no notFound / redirect)");
      assert.ok(visit.lateMs < LATENCY_MS / 2, `every answer within its round trip (late by ${visit.lateMs.toFixed(0)} ms): the waves are exact`);
    }
    const budget = MAX_WAVES[signedIn ? "signedIn" : "signedOut"];
    assert.ok(chain.waves <= budget, `${name}: ${chain.waves} waves, at most ${budget}`);

    const first = chain.statements.filter((st) => st.wave === 1);
    const own = Array.from({ length: chain.waves }, (_, i) => chain.statements.filter((st) => st.wave === i + 1 && !layoutSql.has(st.sql)));
    console.info(`[waves] first wave: ${first.length} statements = layouts ${first.length - own[0].length} + the page's own ${own[0].length}; the page's own per wave: [${own.map((w) => w.length).join(", ")}]`);
    const expected = PAGE_WAVES[signedIn ? "signedIn" : "signedOut"];
    assert.deepEqual(own.map((w) => w.length), [...expected], `${name}: the page's own statements per wave`);
    assert.deepEqual(own[0].filter((st) => !topSql.has(st.sql)).map((st) => st.sql.slice(0, 90)), [], `${name}: wave 1 holds only the top's statements (the poll, the viewer's votes)`);
    own.forEach((wave, i) => assert.ok(wave.length <= KEEP_OPEN, `${name}: a warm server's wave ${i + 1} (${wave.length}) fits the ${KEEP_OPEN} connections it keeps open`));
  });
}
