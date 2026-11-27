// EACH REGION STREAMS AS SOON AS ITS OWN READ IS READY, on the catalyst page. The route's real server
// render (`_render.ts`, as in `catalystWaves.pglite.ts`) for a visit, over the live client against the
// demo database on the wire (`_wire.ts`), with each read's round trip set apart so the moment a region
// completes tells which reads it waited for:
//
//   the head (person, lead, og facts)    500 ms   → the hero region (card, words, action, fine print)
//   the "Also from" list                1100 ms   → the list region, nested in the hero
//
// in two waves (docs/playbooks/services.md §4): the head first, the list once it has settled; and the
// other way round (the list's round trip the shorter), so the hero is shown never to wait for the list; then signed in as
// the catalyst, where the page's viewer hole renders their own version (the hero in the hole, the list nested in
// it on its own read) with the same two reads. A region's
// completion is its server component's `doneAt` (`RenderOutcome.timings`). The person is one of the
// demo's catalysts, given a second nomination here so the list renders. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb, type Db } from "@/db/client";
import { identityToken } from "@/utils/serverIdentity";
import { serveOverTcp, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderRequest, type ComponentTiming } from "./_render";

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };
type Read = "head" | "others";

let served: ServedPglite;
let latency: Record<Read, number> = { head: 500, others: 1100 };
const readOf = new Map<string, Read>();
let route: { root: Module; page: Module };
let identifier = "";
let catalystCookie = "";

before(async () => {
  const demo: Db = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, {
    latencyMs: 500,
    latencyFor: (text) => {
      const read = readOf.get(text);
      return read ? latency[read] : undefined;
    },
  });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  // A pool too large to queue anything: a read waits for the code's own awaits, never for a free connection.
  ((await getDb()) as unknown as { $client: { options: { max: number } } }).$client.options.max = 100;

  // The demo's championing catalyst, championing a second nomination too (so "Also from" has a row).
  const { rows } = (await demo.execute(sql`
    select c.catalyst_profile_id, p.x_handle, c.podcast_id, c.nominee_profile_id from nomination_catalysts c join profiles p on p.id = c.catalyst_profile_id
    where c.claimed_at is not null and p.x_handle is not null order by p.x_handle limit 1`)) as unknown as {
    rows: Array<{ catalyst_profile_id: string; x_handle: string; podcast_id: string; nominee_profile_id: string }>;
  };
  assert.ok(rows[0], "the demo has a championing catalyst");
  identifier = rows[0].x_handle.replace(/^@/, "");
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "catalyst-reveal-test";
  catalystCookie = `dlogos_user=${encodeURIComponent(identityToken({ id: rows[0].catalyst_profile_id, email: "catalyst@example.com", x_handle: rows[0].x_handle }))}; dlogos_signed_in=1`;
  await demo.execute(sql`insert into nomination_catalysts (podcast_id, nominee_profile_id, catalyst_profile_id, name, supported, created_at)
    select s.podcast_id, s.nominee_profile_id, ${rows[0].catalyst_profile_id}, 'Second', true, '2026-10-01 10:00:00+00'
    from nomination_signatures s join profiles n on n.id = s.nominee_profile_id
    where n.slug is not null and not (s.podcast_id = ${rows[0].podcast_id} and s.nominee_profile_id = ${rows[0].nominee_profile_id})
    group by 1, 2 order by count(*) desc, 1, 2 limit 1`);

  installServerRender();
  route = { root: require("@/app/layout"), page: require("@/app/(standalone)/c/[identifier]/page") };
  // Each read's SQL, from its loader run alone (outside a render, `cache()` runs it afresh).
  const loaders = require("@/app/(standalone)/c/_lib/loaders");
  const reads: Array<[Read, () => Promise<unknown>]> = [
    ["head", () => loaders.loadCatalystHead(identifier, false, null)],
    ["others", () => loaders.loadCatalystOthers(identifier, false, null)],
  ];
  for (const [read, run] of reads) {
    const { statements } = await served.record(run);
    assert.equal(statements.length, 1, `the ${read} read is one statement`);
    readOf.set(statements[0].sql, read);
  }
  const head = (await loaders.loadCatalystHead(identifier, false, null)) as { others: number } | null;
  assert.equal(head?.others, 1, "the page lists one other nomination");
  await visit(); // compiles the lazily required modules outside the measured visits
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

async function visit(cookie = "") {
  const props = { params: Promise.resolve({ identifier }), searchParams: Promise.resolve({}) };
  const tree = createElement(route.root.default, {}, createElement(route.page.default, props));
  const log = console.log;
  console.log = () => undefined;
  try {
    return await served.record(() => renderRequest({ cookie }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)]));
  } finally {
    console.log = log;
  }
}

const doneAt = (timings: ComponentTiming[], component: string) => timings.filter((t) => t.component === component).map((t) => t.doneAt);

for (const order of [
  { head: 500, others: 1100 },
  { head: 1100, others: 500 },
] as const) {
  test(`the hero completes when the head answers, the list when its own read does (head ${order.head} ms, list ${order.others} ms)`, async () => {
    latency = { ...order };
    const { result, statements, lateMs } = await visit();
    assert.deepEqual(result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`), [], "no region failed");
    assert.deepEqual(result.signals, [], "the page renders (no notFound / redirect)");
    assert.ok(lateMs < 300, `every answer near its round trip (late by ${lateMs.toFixed(0)} ms)`);
    const t0 = Math.min(...statements.map((s) => s.sentAt));
    const answered = (read: Read) => Math.min(...statements.filter((s) => readOf.get(s.sql) === read).map((s) => s.doneAt)) - t0;
    const at = { head: answered("head"), others: answered("others") };
    // Two waves: the list starts once the head has answered (never beside it), and right then.
    const listSent = statements.filter((s) => readOf.get(s.sql) === "others").map((s) => s.sentAt - t0);
    assert.ok(Math.min(...listSent) >= at.head && Math.max(...listSent) < at.head + 300, `the list starts as the head answers (sent at ${listSent.map(Math.round)} ms, the head at ${Math.round(at.head)} ms)`);
    const hero = doneAt(result.timings, "CatalystHeroRegion").map((t) => t - t0);
    const list = doneAt(result.timings, "CatalystOthersRegion").map((t) => t - t0);
    console.info(`[catalyst reveal] head answered ${Math.round(at.head)} ms, list ${Math.round(at.others)} ms; hero region ${hero.map(Math.round)} ms, list region ${list.map(Math.round)} ms`);
    assert.equal(hero.length, 1, "the hero rendered");
    assert.equal(list.length, 1, "the list rendered");
    assert.ok(hero[0] >= at.head && hero[0] < at.head + 300, "the hero completes when the head answers");
    // Nested in the hero, the list is revealed with it at the earliest; its own completion follows its own read.
    assert.ok(list[0] >= at.others && list[0] < Math.max(at.others, at.head) + 300, "the list completes when its own read answers");
    if (order.head < order.others) assert.ok(hero[0] < at.others, "the hero does not wait for the list");
  });
}

for (const order of [
  { head: 500, others: 1100 },
  { head: 1100, others: 500 },
] as const) {
  test(`signed in as the catalyst: the viewer hole completes when the head answers, the list when its own read does (head ${order.head} ms, list ${order.others} ms)`, async () => {
    latency = { ...order };
    const { result, statements, lateMs } = await visit(catalystCookie);
    assert.deepEqual(result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`), [], "no region failed");
    assert.deepEqual(result.signals, [], "the page renders (no notFound / redirect)");
    assert.ok(lateMs < 300, `every answer near its round trip (late by ${lateMs.toFixed(0)} ms)`);
    const t0 = Math.min(...statements.map((s) => s.sentAt));
    const answered = (read: Read) => Math.min(...statements.filter((s) => readOf.get(s.sql) === read).map((s) => s.doneAt)) - t0;
    const at = { head: answered("head"), others: answered("others") };
    // Two waves: the list starts once the head has answered (never beside it), and right then.
    const listSent = statements.filter((s) => readOf.get(s.sql) === "others").map((s) => s.sentAt - t0);
    assert.ok(Math.min(...listSent) >= at.head && Math.max(...listSent) < at.head + 300, `the list starts as the head answers (sent at ${listSent.map(Math.round)} ms, the head at ${Math.round(at.head)} ms)`);
    const hole = doneAt(result.timings, "Hole").map((t) => t - t0);
    const list = doneAt(result.timings, "CatalystOthersRegion").map((t) => t - t0);
    console.info(`[catalyst reveal] signed in: head answered ${Math.round(at.head)} ms, list ${Math.round(at.others)} ms; viewer hole ${hole.map(Math.round)} ms, list region ${list.map(Math.round)} ms`);
    assert.equal(doneAt(result.timings, "CatalystHeroRegion").length, 0, "the hole answered with the viewer's own page");
    assert.equal(hole.length, 1, "the viewer hole rendered");
    assert.equal(list.length, 1, "the list rendered");
    assert.ok(hole[0] >= at.head && hole[0] < at.head + 300, "the hole completes when the head answers");
    assert.ok(list[0] >= at.others && list[0] < Math.max(at.others, at.head) + 300, "the list completes when its own read answers");
    if (order.head < order.others) assert.ok(hole[0] < at.others, "the hole does not wait for the list");
  });
}
