// WAVES PER REQUEST on a blog post (`/blog/[slug]`). The route's real server render (`_render.ts`): the
// root and app layouts (the shell), the page (head, hero, body, Keep reading) and `generateMetadata`
// beside them, for an uncached first visit (every `"use cache"` read runs), over the live client
// (node-postgres, the pool at the transaction pooler's size) against the demo database on the wire
// (`_wire.ts`, 500 ms per round trip). A wave is one sequential round trip on the request's critical
// path; the statements per wave run side by side. Every demo post, signed out (the page has no viewer
// hole: a signed-in visitor's render is the same). Prints each wave's statements with the frames that
// sent them. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb, KEEP_OPEN, poolOptions } from "@/db/client";
import { formatWaves, serveOverTcp, sqlSentBy, traceCallers, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderPath, renderRequest } from "./_render";

/**
 * TWO waves (docs/playbooks/services.md §4, "Two waves"): the gate first (the head, hero and body), Keep
 * reading (below the article) once it has settled; both take the slug (`services/blog` `getBlogPostGate`,
 * `listRelatedPostsBySlug`), so neither waits for the other's ids. History: 4 on the demo posts before
 * 2026-10-21 (the gate's post, then its tags; Keep reading after the gate, by its id and category: the
 * same-category read, then the fill read when the category had fewer than three others); 1 until 2026-10-22.
 */
const MAX_WAVES = 2;
/** The page's own statements per wave (a warm server has the layouts' reads cached): the gate, then Keep reading. */
const PAGE_WAVES = [1, 1] as const;
const LATENCY_MS = 500;
const ATTEMPTS = 3;

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };

let served: ServedPglite;
let callerOf: (sql: string) => string | null;
let pool: Pool & { options: { max: number }; totalCount: number };
const APP_POOL = poolOptions("postgres://u@pooler.test:6543/postgres").max;
let route: { root: Module; app: Module; page: Module };
let slugs: string[] = [];
const layoutSql = new Set<string>();
/** The gate's statement (wave 1), by SQL text: read alone. */
const gateSql = new Set<string>();

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  pool = ((await getDb()) as unknown as { $client: typeof pool }).$client;
  pool.options.max = APP_POOL;
  callerOf = traceCallers(pool, () => {
    const path = renderPath();
    return path.length ? [path[0], ...(path.length > 4 ? ["…"] : []), ...path.slice(Math.max(1, path.length - 3))].join(">") : null;
  });
  const { rows } = (await demo.execute(sql`select slug from blog_posts where status = 'published' order by published_at desc`)) as unknown as { rows: { slug: string }[] };
  slugs = rows.map((r) => r.slug);
  assert.ok(slugs.length >= 2, "the demo has posts");

  installServerRender();
  route = { root: require("@/app/layout"), app: require("@/app/(app)/layout"), page: require("@/app/(app)/blog/[slug]/page") };
  const loaders = require("@/app/(app)/blog/[slug]/_lib/loaders");
  await sqlSentBy(served, [() => loaders.loadBlogPostGate(slugs[0])], gateSql);
  await visit(slugs[0]); // compiles the lazily required modules outside a measured visit
  const layouts = createElement(route.root.default, {}, createElement(route.app.default, {}, null));
  const log = console.log;
  console.log = () => undefined;
  try {
    const { statements } = await served.record(() => renderRequest({ cookie: "" }, () => [asRoot("layouts", () => layouts)]));
    for (const st of statements) layoutSql.add(st.sql);
  } finally {
    console.log = log;
  }
});

after(async () => {
  await pool.end();
  await served.close();
});

/** One uncached first visit, as Next renders it for a browser: the layouts around the page, the metadata beside them. */
async function visit(slug: string) {
  const props = { params: Promise.resolve({ slug }) };
  const tree = createElement(route.root.default, {}, createElement(route.app.default, {}, createElement(route.page.default, props)));
  const log = console.log;
  console.log = () => undefined;
  try {
    return await served.record(() => renderRequest({ cookie: "" }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)]));
  } finally {
    console.log = log;
  }
}

/** A visit whose answers all came back within half their round trip (a loaded machine is measured again). */
async function exactVisit(slug: string) {
  let report!: Awaited<ReturnType<typeof visit>>;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    while (pool.totalCount > 0) await new Promise((r) => setTimeout(r, 250));
    report = await visit(slug);
    if (report.lateMs < LATENCY_MS / 2) return report;
    console.info(`[blog waves] attempt ${attempt}: an answer came back ${report.lateMs.toFixed(0)} ms late (machine load); measuring again`);
  }
  return report;
}

test("an uncached first visit to every post: two waves, the gate first, each within the connections a warm server keeps open", async () => {
  for (const slug of slugs) {
    const report = await exactVisit(slug);
    console.info(`[blog waves] /blog/${slug}: ${formatWaves(report, { callerOf })}`);
    assert.deepEqual(report.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`), [], "no region failed");
    assert.deepEqual(report.result.signals, [], "the post renders (no notFound)");
    assert.ok(report.lateMs < LATENCY_MS / 2, `every answer within its round trip (late by ${report.lateMs.toFixed(0)} ms)`);
    assert.ok(report.waves <= MAX_WAVES, `/blog/${slug}: ${report.waves} waves, at most ${MAX_WAVES}`);
    const own = Array.from({ length: report.waves }, (_, i) => report.statements.filter((st) => st.wave === i + 1 && !layoutSql.has(st.sql)));
    assert.deepEqual(own.map((w) => w.length), [...PAGE_WAVES], `/blog/${slug}: the page's own statements per wave`);
    assert.ok(own[0].every((st) => gateSql.has(st.sql)), `/blog/${slug}: wave 1 holds only the gate`);
    for (const wave of own) assert.ok(wave.length <= KEEP_OPEN);
  }
});
