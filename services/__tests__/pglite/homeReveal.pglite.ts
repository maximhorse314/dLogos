// EACH DASHBOARD REGION STREAMS AS SOON AS ITS OWN READS ANSWER, on /home. The page's server render (its
// viewer holes, as in `homeWaves.pglite.ts`), for an uncached first visit, signed in as the demo fan, over the live client against the demo database on the wire (`_wire.ts`), with each read's
// round trip set apart so the moment a region completes tells which reads it waited for:
//
//   the board bundle                          500 ms
//   the site's updates                       1000 ms
//   the suggestions bundle                   1500 ms
//   the trending deck                        2100 ms
//
// Two waves (`startHomeReads`, docs/playbooks/services.md §4): the board bundle first (wave 1, the top), the
// site's updates, the suggestions bundle and the trending deck once it has settled (wave 2). So the board
// region (masthead, next actions, your nominations, episodes) completes at ~500 ms, on wave 1 alone; the
// updates panel, its own boundary, at ~1500 ms; the suggestions band waits for its own bundle (~2000) and
// for the trending top-up the demo fan's one show needs (~2600), started beside it, not after it. A region's
// completion is its server
// component's `doneAt` (`RenderOutcome.timings`): its output walked to the end, the `<Suspense>`
// boundaries below it left out, i.e. when Fizz could reveal it. `npm run test:pglite`.
import { after, before, test } from "node:test";
import { createElement } from "react";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb } from "@/db/client";
import { IDS } from "@/mocks/demo/fixtures/ids";
import { identityToken } from "@/utils/serverIdentity";
import { serveOverTcp, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderRequest, type ComponentTiming } from "./_render";

const LATENCY = { board: 500, updates: 1000, suggestions: 1500, trending: 2100 } as const;
type Tier = keyof typeof LATENCY;

type Module = Record<string, (...args: any[]) => any>;

let served: ServedPglite;
/** SQL text → the tier it belongs to (filled before the measured render). */
const tierOf = new Map<string, Tier>();
let page: Module;
let fan: { profileId: string; email: string; cookie: string };

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, {
    latencyMs: LATENCY.board,
    latencyFor: (text) => {
      const tier = tierOf.get(text);
      return tier ? LATENCY[tier] : undefined;
    },
  });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "home-reveal-test";
  // A pool too large to queue anything: a read waits for the code's own awaits, never for a free connection.
  ((await getDb()) as unknown as { $client: { options: { max: number } } }).$client.options.max = 100;
  const { rows } = await (demo as unknown as { $client: PGlite }).$client.query<{ email: string }>("select email from profiles where id = $1", [IDS.voterMaya]);
  const email = rows[0].email;
  fan = { profileId: IDS.voterMaya, email, cookie: `dlogos_user=${encodeURIComponent(identityToken({ id: IDS.voterMaya, email, x_handle: null }))}` };

  installServerRender();
  page = require("@/app/(app)/home/page");
  const loaders: Module = require("@/app/(app)/home/_lib/loaders");
  // Each slow read's SQL, from the loader run alone (outside a render `cache()` runs it afresh).
  const reads: Array<[Tier, () => Promise<unknown>]> = [
    ["updates", () => loaders.loadUpdates()],
    ["suggestions", () => loaders.loadSuggestionsBundle(fan.profileId)],
    ["trending", () => loaders.loadTrending()],
  ];
  const log = console.log;
  console.log = () => undefined;
  try {
    for (const [tier, read] of reads) {
      const { statements } = await served.record(() => renderRequest({}, () => [read()]));
      assert.ok(statements.length > 0, `the ${tier} read sends a statement`);
      for (const s of statements) tierOf.set(s.sql, tier);
    }
    // The board's own statements stay at the base round trip, even where they share SQL with a slow tier.
    const { statements } = await served.record(() => renderRequest({}, () => [loaders.loadBoardBundle(fan.profileId, fan.email, null)]));
    for (const s of statements) tierOf.delete(s.sql);
  } finally {
    console.log = log;
  }
  await visit();
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

async function visit() {
  const log = console.log;
  console.log = () => undefined;
  try {
    return await served.record(() => renderRequest({ cookie: fan.cookie }, () => [asRoot("page", () => createElement(page.default, {}))]));
  } finally {
    console.log = log;
  }
}

const doneAt = (timings: ComponentTiming[], component: string) => timings.filter((t) => t.component === component).map((t) => t.doneAt);

test("an uncached first visit: the board completes on its own bundle, the updates on the feed, the suggestions band on its own", async () => {
  // Open connections for every read first, so no measured read also pays a connection's handshake.
  const pool = ((await getDb()) as unknown as { $client: Pool }).$client;
  await Promise.all(Array.from({ length: 8 }, () => pool.query("select 1")));
  const { result, statements, lateMs } = await visit();
  assert.deepEqual(
    result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
    [],
    "no region failed",
  );
  assert.deepEqual(result.signals, [], "the dashboard renders (no redirect)");
  assert.ok(lateMs < (LATENCY.updates - LATENCY.board) / 2, `every answer near its round trip (late by ${lateMs.toFixed(0)} ms)`);

  const tier = (text: string): Tier => tierOf.get(text) ?? "board";
  const answered = (t: Tier) => Math.max(...statements.filter((s) => tier(s.sql) === t).map((s) => s.doneAt));
  const t0 = Math.min(...statements.map((s) => s.sentAt));
  const at = { board: answered("board"), updates: answered("updates"), suggestions: answered("suggestions"), trending: answered("trending") };
  for (const [name, ms] of Object.entries(at)) assert.ok(Number.isFinite(ms), `the render sent the ${name} read`);
  const ms = (t: number) => Math.round(t - t0);
  const regions = result.timings
    .filter((t) => /Region$/.test(t.component))
    .sort((a, b) => a.doneAt - b.doneAt)
    .map((t) => `  ${String(ms(t.doneAt)).padStart(5)} ms  ${t.component}`);
  console.info(
    `[reveal] /home (Maya); round trips ${JSON.stringify(LATENCY)} ms; answered: board ${ms(at.board)}, updates ${ms(at.updates)}, suggestions ${ms(at.suggestions)}, trending ${ms(at.trending)} ms\n` +
      `regions (complete at):\n${regions.join("\n")}`,
  );

  const [board] = doneAt(result.timings, "BoardRegion");
  const [band] = doneAt(result.timings, "SuggestionsRegion");
  const [updates] = doneAt(result.timings, "UpdatesRegion");
  assert.ok(board !== undefined && band !== undefined && updates !== undefined, "every region rendered");
  assert.ok(board < Math.min(at.updates, at.suggestions, at.trending), `the board completed at ${ms(board)} ms, before the updates (${ms(at.updates)}), suggestions (${ms(at.suggestions)}) and trending (${ms(at.trending)}) reads answered`);
  assert.ok(updates >= at.updates && updates < at.suggestions, `the updates panel completed at ${ms(updates)} ms, on the site's feed (${ms(at.updates)} ms) alone`);
  assert.ok(band >= at.suggestions, `the suggestions band completed at ${ms(band)} ms, after its own bundle (${ms(at.suggestions)} ms)`);
  // Wave 2: once the board answered (never beside it), and right then.
  for (const t of ["updates", "suggestions", "trending"] as const) {
    const sent = statements.filter((s) => tier(s.sql) === t).map((s) => s.sentAt);
    assert.ok(Math.min(...sent) >= at.board, `the ${t} read started after wave 1 settled (sent at ${sent.map(ms).join(", ")} ms, the board answered at ${ms(at.board)} ms)`);
    assert.ok(Math.max(...sent) < at.board + LATENCY.board, `the ${t} read started as wave 1 settled (sent at ${sent.map(ms).join(", ")} ms)`);
  }
  assert.ok(band >= at.trending, `the suggestions band completed at ${ms(band)} ms, after the top-up it needs (${ms(at.trending)} ms)`);
});
