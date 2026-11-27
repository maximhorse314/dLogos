// WAVES PER REQUEST on the profile page (`/profiles/[slug]`). The route's real server render
// (`_render.ts`): the root and app layouts, the page (every region, section, live and viewer hole) and
// `generateMetadata` beside them, for an uncached first visit (every `"use cache"` read runs), over the
// live client (node-postgres, the pool at the transaction pooler's size) against the demo database on
// the wire (`_wire.ts`, 500 ms per round trip). A wave is one sequential round trip on the request's
// critical path (`assignWaves`). Two profiles (the most-voted speaker, and the most active registered
// fan), signed out and signed in (a fan who voted for the speaker). Prints each wave's statements with
// the app frames that sent them. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb, KEEP_OPEN, poolOptions } from "@/db/client";
import { identityToken } from "@/utils/serverIdentity";
import { NODE_TYPE_THRESHOLD } from "@/constants";
import { formatWaves, serveOverTcp, sqlSentBy, traceCallers, type ServedPglite, type WaveReport } from "./_wire";
import { asRoot, installServerRender, renderPath, renderRequest, type RenderOutcome } from "./_render";

/**
 * The most waves an uncached first visit may take by the code's own awaits, either view: TWO, signed in or
 * out (docs/playbooks/services.md §4, "Two waves"). Wave 1, the top of the page: the entity statement (and
 * the viewer's, whose stars paint the nav and the hero). Wave 2, once the entity has settled: every other
 * read, keyed by the route's slug, and, signed in, the board's Shape / Rally read (the shows the viewer
 * voted on, then which of them they shaped), started from the viewer model as the viewer's statement
 * answers (`viewerHoles.tsx`), not from the board's rows (which would make it a third).
 * History (develop before this branch): 4 signed out, 5 signed in, either view; 1 and 2 until 2026-10-22.
 */
const MAX_WAVES = { signedOut: 2, signedIn: 2 } as const;
/**
 * The page's own statements per wave on a WARM server (the layouts' reads cached), each within the
 * connections a warm server keeps open (`KEEP_OPEN`, docs/playbooks/services.md §4). Wave 1: the entity
 * (and the viewer's). Wave 2: board, money, content, play, live (the content and play statements decide the
 * default view and the layout in SQL, so none waits for the gate's answer); signed in on the speaker view,
 * the Shape / Rally read's two statements. History (develop): 1 (the gate; every other read waited for its
 * id); one wave of 5, then 6 (7 signed in), until 2026-10-22.
 */
const PAGE_WAVES: Record<string, { signedOut: readonly number[]; signedIn: readonly number[] }> = {
  speaker: { signedOut: [1, 5], signedIn: [2, 7] },
  fan: { signedOut: [1, 5], signedIn: [2, 5] },
};
/** The viewer's statement (wave 1), by what only it reads. */
const VIEWER_SQL = /"speaker_favorites"/;
/** Each round trip; long enough that PGlite (one statement at a time) answers a whole wave within it. */
const LATENCY_MS = 500;

type Row = Record<string, any>;
type Profile = { name: string; slug: string; viewerCookie: string };
type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };

let served: ServedPglite;
let callerOf: (sql: string) => string | null;
let pool: Pool & { options: { max: number } };
/** The Next app's pool size (the transaction pooler's), not the local URL's. */
const APP_POOL = poolOptions("postgres://u@pooler.test:6543/postgres").max;
let route: { root: Module; app: Module; page: Module };
const profiles: Profile[] = [];
/** The root and app layouts' statements, by SQL text: from a render of the layouts alone. */
const layoutSql = new Set<string>();
/** The entity statement (wave 1), by SQL text: read alone. */
const topSql = new Set<string>();

const cookieOf = (id: string, email: string) => `dlogos_user=${encodeURIComponent(identityToken({ id, email, x_handle: null }))}`;

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "profile-waves-test";
  pool = ((await getDb()) as unknown as { $client: Pool & { options: { max: number } } }).$client;
  callerOf = traceCallers(pool, () => {
    const path = renderPath();
    return path.length ? [path[0], ...(path.length > 4 ? ["…"] : []), ...path.slice(Math.max(1, path.length - 3))].join(">") : null;
  });

  const rows = async (query: ReturnType<typeof sql>) => ((await demo.execute(query)) as unknown as { rows: Row[] }).rows;
  // The most-voted speaker, and a signer of theirs with an address (the signed-in visitor).
  const [speaker] = await rows(sql`
    select n.slug, s.signer_id, s.email from nomination_signatures s join profiles n on n.id = s.nominee_profile_id
    where n.slug is not null and s.signer_id is not null and s.email is not null
      and n.id = (select nominee_profile_id from nomination_signatures group by 1 order by count(*) desc limit 1)
    order by s.created_at limit 1`);
  assert.ok(speaker, "the demo has a voted speaker with a signer");
  profiles.push({ name: "speaker", slug: speaker.slug, viewerCookie: cookieOf(speaker.signer_id, speaker.email) });
  // The fan with the most favourites and votes (the demo has no registered profile, so their own feed is empty).
  const [fan] = await rows(sql`
    select slug from (
      select p.slug,
        (select count(*) from podcast_favorites f where f.profile_id = p.id) + (select count(*) from speaker_favorites f where f.profile_id = p.id)
          + (select count(*) from nomination_favorites f where f.profile_id = p.id) + (select count(*) from nomination_signatures s where s.signer_id = p.id) as n
      from profiles p
      where p.slug is not null and p.slug <> ${speaker.slug} and coalesce(p.node_type, case when coalesce(p.x_follower_count, 0) >= ${NODE_TYPE_THRESHOLD} then 'kol' else 'fan' end) = 'fan'
        and coalesce(p.page_config ->> 'view_override', 'fan') = 'fan'
    ) t order by n desc, slug limit 1`);
  assert.ok(fan, "the demo has a fan");
  profiles.push({ name: "fan", slug: fan.slug, viewerCookie: cookieOf(speaker.signer_id, speaker.email) });

  installServerRender();
  const loaders = require("@/app/(app)/profiles/[slug]/_lib/loaders");
  await sqlSentBy(served, profiles.map((p) => () => loaders.loadProfileEntity(p.slug)), topSql);
  route = { root: require("@/app/layout"), app: require("@/app/(app)/layout"), page: require("@/app/(app)/profiles/[slug]/page") };
  // One unmeasured visit each, signed in: the lazily required modules compile here.
  for (const profile of profiles) await firstVisit(profile, profile.viewerCookie, APP_POOL);
  for (const cookie of ["", profiles[0].viewerCookie]) {
    const params = Promise.resolve({ slug: profiles[0].slug });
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
async function firstVisit(profile: Profile, cookie: string, poolSize: number): Promise<{ result: RenderOutcome; lateMs: number } & WaveReport> {
  pool.options.max = poolSize;
  const props = { params: Promise.resolve({ slug: profile.slug }), searchParams: Promise.resolve({}) };
  const tree = createElement(route.root.default, { params: props.params }, createElement(route.app.default, { params: props.params }, createElement(route.page.default, props)));
  const log = console.log;
  console.log = () => undefined;
  try {
    return await served.record(() => renderRequest({ cookie }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)]));
  } finally {
    console.log = log;
  }
}

/** A visit whose answers all came back within half their round trip (exact waves); measured again on a late one. */
const ATTEMPTS = 3;
async function exactVisit(profile: Profile, cookie: string, poolSize: number) {
  let visit!: Awaited<ReturnType<typeof firstVisit>>;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (poolSize === APP_POOL) while (pool.totalCount > 0) await new Promise((r) => setTimeout(r, 250));
    visit = await firstVisit(profile, cookie, poolSize);
    if (visit.lateMs < LATENCY_MS / 2) return visit;
    console.info(`[waves] attempt ${attempt}: an answer came back ${visit.lateMs.toFixed(0)} ms late (machine load); measuring again`);
  }
  return visit;
}

async function check(profile: Profile, signedIn: boolean) {
  const name = `${profile.name} (/profiles/${profile.slug}), signed ${signedIn ? "in" : "out"}`;
  const cookie = signedIn ? profile.viewerCookie : "";
  const pooled = await exactVisit(profile, cookie, APP_POOL);
  const chain = await exactVisit(profile, cookie, 100);
  console.info(`[waves] ${name}: ${chain.result.components} server components`);
  console.info(`[waves] by the code's awaits (no pool limit): ${formatWaves(chain, { callerOf })}`);
  console.info(`[waves] on the app's pool of ${APP_POOL}: ${pooled.waves} wave(s), [${pooled.perWave.join(", ")}] per wave`);
  for (const visit of [chain, pooled]) {
    assert.deepEqual(
      visit.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
      [],
      "no region failed",
    );
    assert.deepEqual(visit.result.signals, [], "the profile renders (no notFound / redirect)");
    assert.ok(visit.statements.length > 0, "the render read the database over the wire");
    assert.ok(visit.lateMs < LATENCY_MS / 2, `every answer within its round trip in one of ${ATTEMPTS} attempts (late by ${visit.lateMs.toFixed(0)} ms): the waves are exact`);
  }
  const first = chain.statements.filter((st) => st.wave === 1);
  const layouts = first.filter((st) => layoutSql.has(st.sql));
  const own = Array.from({ length: chain.waves }, (_, i) => chain.statements.filter((st) => st.wave === i + 1 && !layoutSql.has(st.sql)));
  console.info(`[waves] first wave: ${first.length} statements = layouts ${layouts.length} + the page's own ${own[0].length}; the page's own per wave: [${own.map((w) => w.length).join(", ")}]`);
  const budget = MAX_WAVES[signedIn ? "signedIn" : "signedOut"];
  assert.ok(chain.waves <= budget, `${name}: ${chain.waves} waves, at most ${budget}`);
  const expected = PAGE_WAVES[profile.name][signedIn ? "signedIn" : "signedOut"];
  assert.deepEqual(own.map((w) => w.length), [...expected], `${name}: the page's own statements per wave`);
  assert.deepEqual(own[0].filter((st) => !topSql.has(st.sql) && !VIEWER_SQL.test(st.sql)).map((st) => st.sql.slice(0, 90)), [], `${name}: wave 1 holds only the top's statements (the entity, the viewer's)`);
  assert.ok(first.some((st) => topSql.has(st.sql)), `${name}: the entity statement is in wave 1`);
  own.forEach((wave, i) => assert.ok(wave.length <= KEEP_OPEN, `${name}: a warm server's wave ${i + 1} (${wave.length}) fits the ${KEEP_OPEN} connections it keeps open`));
}

for (const [index, view] of Array.from(["speaker", "fan"].entries())) {
  for (const signedIn of [false, true]) {
    test(`the ${view} view, an uncached first visit, signed ${signedIn ? "in" : "out"}: within the wave budget`, () => check(profiles[index], signedIn));
  }
}
