// THE LAYOUTS' SHARE of an uncached first visit: the root and app layouts (the shell: nav, sidebar,
// footer, the root shell prefetch) rendered around a page that reads nothing, through the route's real
// server render (`_render.ts`) over the live client against the demo database on the wire (`_wire.ts`,
// 500 ms per round trip). Every `"use cache"` read runs, as on a cold instance before the shell's reads
// are cached. The page's own reads are `nominationWaves.pglite.ts`'s. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb, poolOptions } from "@/db/client";
import { formatWaves, serveOverTcp, traceCallers, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderPath, renderRequest } from "./_render";

/**
 * The layouts' statements on an uncached render: ONE, the shell's deploy-tier bundle
 * (`services/discovery` `getShellBundle`: the footer's strip and constellation and the root shell
 * prefetch's saved-page picks). History: 7 statements before the bundle (2026-10-21).
 */
const MAX_STATEMENTS = 1;
const LATENCY_MS = 500;

type Module = { default: (props: any) => any };

let served: ServedPglite;
let callerOf: (sql: string) => string | null;
let route: { root: Module; app: Module };

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  const pool = ((await getDb()) as unknown as { $client: Pool & { options: { max: number } } }).$client;
  pool.options.max = poolOptions("postgres://u@pooler.test:6543/postgres").max; // the app's pool (the transaction pooler's), not the local URL's
  callerOf = traceCallers(pool, () => {
    const path = renderPath();
    return path.length ? [path[0], ...(path.length > 4 ? ["…"] : []), ...path.slice(Math.max(1, path.length - 3))].join(">") : null;
  });
  installServerRender();
  route = { root: require("@/app/layout"), app: require("@/app/(app)/layout") };
  await visit(); // compiles the lazily required modules outside the measured visit
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

function visit() {
  const tree = createElement(route.root.default, {}, createElement(route.app.default, {}, createElement("main")));
  const log = console.log;
  console.log = () => undefined;
  return served.record(() => renderRequest({ cookie: "" }, () => [asRoot("layouts", () => tree)])).finally(() => {
    console.log = log;
  });
}

test("the layouts read the site-wide data in one statement on an uncached render", async () => {
  const report = await visit();
  console.info(`[layout waves] ${formatWaves(report, { callerOf, width: 70 })}`);
  assert.deepEqual(report.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`), [], "no region failed");
  assert.ok(report.lateMs < LATENCY_MS / 2, `every answer within its round trip (late by ${report.lateMs.toFixed(0)} ms)`);
  assert.equal(report.waves, 1, "one wave");
  assert.ok(report.statements.length <= MAX_STATEMENTS, `${report.statements.length} statements, at most ${MAX_STATEMENTS}`);
});
