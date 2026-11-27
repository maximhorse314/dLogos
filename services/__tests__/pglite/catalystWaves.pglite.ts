// WAVES PER REQUEST on the catalyst page (`/c/[identifier]`). The route's real server render
// (`_render.ts`): the root layout, the page (the stage, the hero region and the "Also from" list nested
// in it) and `generateMetadata` beside them, for a first visit (the page is read per visit: it is never
// saved), over the live client (node-postgres, the pool at the transaction pooler's size) against the
// demo database on the wire (`_wire.ts`, 500 ms per round trip), signed out and signed in as the catalyst
// themself (the page's viewer hole renders their own version, `renderCatalyst`, in the same response).
// Prints each wave's statements with the app frames that sent them. `npm run test:pglite`.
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
 * The most waves a visit may take by the code's own awaits: TWO (docs/playbooks/services.md §4, "Two
 * waves"). Both of the page's statements are keyed by the identifier, so neither waits for the other's
 * ids: the head (person, lead, og facts: the top) first, the "Also from" list (below the hero) once it
 * has settled; the og chain takes its page facts from the head. History: 4 waves before (the person,
 * their rows, the shows and nominees, then 8 statements per nomination), 5 with the metadata's og read;
 * 1 until 2026-10-22.
 */
const MAX_WAVES = 2;
/** The page's own statements per wave: the head, then the list (history: one wave of 2; before, 1, then 1, 2 and 8 per nomination). */
const PAGE_WAVES = [1, 1] as const;
/** The head's statement (wave 1), by SQL text: read alone for each visit's link. */
const headSql = new Set<string>();
const LATENCY_MS = 500;

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };
type Visit = { name: string; identifier: string; query: Record<string, string>; cookie: string };

let served: ServedPglite;
let callerOf: (sql: string) => string | null;
let pool: Pool & { options: { max: number } };
const APP_POOL = poolOptions("postgres://u@pooler.test:6543/postgres").max;
let route: { root: Module; page: Module };
const visits: Visit[] = [];
/** The root layout's statements, by SQL text: from a render of the layout alone. */
const layoutSql = new Set<string>();

before(async () => {
  const demo: Db = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  pool = ((await getDb()) as unknown as { $client: Pool & { options: { max: number } } }).$client;
  callerOf = traceCallers(pool, () => {
    const path = renderPath();
    return path.length ? [path[0], ...(path.length > 4 ? ["…"] : []), ...path.slice(Math.max(1, path.length - 3))].join(">") : null;
  });

  // The demo's two catalysts: one championing (a public page), one invited (the `?claim` link naming its nomination).
  const { rows } = (await demo.execute(sql`
    select p.id, p.email, p.x_handle, c.claimed_at is not null as claimed, pc.slug as podcast_slug, n.slug as guest_slug
    from nomination_catalysts c join profiles p on p.id = c.catalyst_profile_id
    join podcasts pc on pc.id = c.podcast_id join profiles n on n.id = c.nominee_profile_id
    where p.x_handle is not null and (c.supported or c.invited_at is not null) order by 2 desc, 1`)) as unknown as {
    rows: Array<{ id: string; email: string | null; x_handle: string; claimed: boolean; podcast_slug: string; guest_slug: string }>;
  };
  const champion = rows.find((r) => r.claimed);
  const invited = rows.find((r) => !r.claimed);
  assert.ok(champion && invited, "the demo has a championing and an invited catalyst");
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "catalyst-waves-test";
  // Signed in as the catalyst themself: the viewer hole renders their own page.
  const as = (r: { id: string; email: string | null; x_handle: string }) =>
    `dlogos_user=${encodeURIComponent(identityToken({ id: r.id, email: r.email ?? "catalyst@example.com", x_handle: r.x_handle }))}; dlogos_signed_in=1`;
  const championVisit = { name: "a champion's page", identifier: champion.x_handle.replace(/^@/, ""), query: {} };
  const inviteVisit = { name: "an invite link", identifier: invited.x_handle.replace(/^@/, ""), query: { claim: "", nom: `${invited.podcast_slug}/${invited.guest_slug}` } };
  visits.push({ ...championVisit, cookie: "" }, { ...inviteVisit, cookie: "" });
  visits.push({ ...championVisit, name: `${championVisit.name}, the catalyst signed in`, cookie: as(champion) }, { ...inviteVisit, name: `${inviteVisit.name}, the catalyst signed in`, cookie: as(invited) });

  installServerRender();
  route = { root: require("@/app/layout"), page: require("@/app/(standalone)/c/[identifier]/page") };
  const loaders = require("@/app/(standalone)/c/_lib/loaders");
  await sqlSentBy(
    served,
    [() => loaders.loadCatalystHead(championVisit.identifier, false, null), () => loaders.loadCatalystHead(inviteVisit.identifier, true, inviteVisit.query.nom)],
    headSql,
  );
  for (const v of visits) await firstVisit(v, APP_POOL); // compiles the lazily required modules outside the measured visits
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
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

const quiet = async <T>(work: () => Promise<T>): Promise<T> => {
  const log = console.log;
  console.log = () => undefined;
  try {
    return await work();
  } finally {
    console.log = log;
  }
};

/** One visit, as Next renders it for a browser: the layout around the page, the metadata beside them. */
function firstVisit(v: Visit, poolSize: number): Promise<{ result: RenderOutcome; lateMs: number } & WaveReport> {
  pool.options.max = poolSize;
  const props = { params: Promise.resolve({ identifier: v.identifier }), searchParams: Promise.resolve(v.query) };
  const tree = createElement(route.root.default, {}, createElement(route.page.default, props));
  return quiet(() => served.record(() => renderRequest({ cookie: v.cookie }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)])));
}

function assertClean(name: string, visit: { result: RenderOutcome; lateMs: number; statements: readonly unknown[] }) {
  assert.deepEqual(
    visit.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
    [],
    `${name}: no region failed`,
  );
  assert.deepEqual(visit.result.signals, [], `${name}: the page renders (no notFound / redirect)`);
  assert.ok(visit.lateMs < LATENCY_MS / 2, `${name}: every answer within its round trip (late by ${visit.lateMs.toFixed(0)} ms)`);
}

test("a visit, signed out and signed in: two waves, the head first, then the list, on a pool that keeps them open", async () => {
  for (const v of visits) {
    const name = `${v.name} (/c/${v.identifier}${Object.keys(v.query).length ? `?${new URLSearchParams(v.query)}` : ""})`;
    const chain = await firstVisit(v, 100);
    const pooled = await firstVisit(v, APP_POOL);
    console.info(`[catalyst waves] ${name}, by the code's awaits: ${formatWaves(chain, { callerOf })}`);
    for (const visit of [chain, pooled]) assertClean(name, visit);
    const visitorHero = chain.result.timings.some((t) => t.component === "CatalystHeroRegion");
    assert.equal(visitorHero, !v.cookie, `${name}: ${v.cookie ? "the viewer hole answers with their own page" : "the visitor's regions render"}`);
    assert.ok(chain.waves <= MAX_WAVES, `${name}: ${chain.waves} waves, at most ${MAX_WAVES}`);
    assert.ok(pooled.waves <= MAX_WAVES, `${name}: on the app's pool of ${APP_POOL}, ${pooled.waves} waves`);
    const own = Array.from({ length: chain.waves }, (_, i) => chain.statements.filter((st) => st.wave === i + 1 && !layoutSql.has(st.sql)));
    assert.deepEqual(own.map((w) => w.length), [...PAGE_WAVES], `${name}: the page's own statements per wave`);
    assert.ok(own[0].every((st) => headSql.has(st.sql)), `${name}: wave 1 holds only the head`);
    for (const wave of own) assert.ok(wave.length <= KEEP_OPEN, `${name}: a warm server's wave fits the ${KEEP_OPEN} connections it keeps open`);
  }
});
