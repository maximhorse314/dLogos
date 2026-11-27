// EACH REGION STREAMS AS SOON AS ITS OWN DATA IS READY, on a blog post (`/blog/[slug]`). The route's real
// server render (`_render.ts`, as in `blogPostWaves.pglite.ts`) for an uncached first visit over the live
// client against the demo database on the wire (`_wire.ts`), with the page's two reads' round trips set
// apart, both ways round, so the moment a region completes tells which read it waited for:
//
//   gate slow:     Keep reading  500 ms, the gate 1100 ms   (Keep reading starts as the gate answers: wave 2)
//   related slow:  the gate      500 ms, Keep reading 1100  (the head, hero and body must not wait for it)
//
// Two waves (docs/playbooks/services.md §4): the gate first, Keep reading once it has settled, so Keep
// reading always answers after the gate; what the test holds is that it starts right then, and that the
// gate's regions never wait for it.
//
// A region's completion is its server component's `doneAt` (`RenderOutcome.timings`): its output walked
// to the end, the `<Suspense>` boundaries below it left out, i.e. when Fizz could reveal it.
// `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb } from "@/db/client";
import { serveOverTcp, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderRequest, type ComponentTiming } from "./_render";

const FAST = 500;
const SLOW = 1100;
type Read = "gate" | "related";
/** The gate's regions: they render from the post alone. */
const GATE_REGIONS = ["HeadRegion", "HeroRegion", "BodyRegion"] as const;
const RELATED_REGIONS = ["RelatedPosts"] as const;

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };

let served: ServedPglite;
let slow: Read = "gate";
const readOf = new Map<string, Read>();
let route: { root: Module; app: Module; page: Module };
let slug: string;

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, {
    latencyMs: FAST,
    latencyFor: (text) => (readOf.get(text) === slow ? SLOW : undefined),
  });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  // A pool too large to queue anything: a read waits for the code's own awaits, never for a free connection.
  ((await getDb()) as unknown as { $client: { options: { max: number } } }).$client.options.max = 100;
  const { rows } = (await demo.execute(sql`select slug from blog_posts where status = 'published' order by published_at desc limit 1`)) as unknown as { rows: { slug: string }[] };
  slug = rows[0].slug;

  installServerRender();
  route = { root: require("@/app/layout"), app: require("@/app/(app)/layout"), page: require("@/app/(app)/blog/[slug]/page") };
  // Each read's SQL, from its loader run alone (outside a render, `cache()` runs it afresh).
  const loaders = require("@/app/(app)/blog/[slug]/_lib/loaders");
  const log = console.log;
  console.log = () => undefined;
  try {
    for (const [read, run] of [["gate", () => loaders.loadBlogPostGate(slug)], ["related", () => loaders.loadRelated(slug)]] as const) {
      const { statements } = await served.record(run);
      assert.equal(statements.length, 1, `the ${read} read is one statement`);
      readOf.set(statements[0].sql, read);
    }
  } finally {
    console.log = log;
  }
  assert.equal(new Set(readOf.values()).size, 2, "the two reads send different statements");
  await visit(); // compiles the lazily required modules outside a measured visit
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

async function visit() {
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

const doneAt = (timings: ComponentTiming[], component: string) => timings.filter((t) => t.component === component).map((t) => t.doneAt);

for (const which of ["gate", "related"] as const) {
  test(`an uncached first visit with the ${which} read slow: every region completes when its own read answers`, async () => {
    slow = which;
    const { result, statements, lateMs } = await visit();
    assert.deepEqual(result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`), [], "no region failed");
    assert.deepEqual(result.signals, [], "the post renders (no notFound)");
    assert.ok(lateMs < (SLOW - FAST) / 2, `every answer near its round trip (late by ${lateMs.toFixed(0)} ms)`);
    const answered = (read: Read) => Math.min(...statements.filter((s) => readOf.get(s.sql) === read).map((s) => s.doneAt));
    const at = { gate: answered("gate"), related: answered("related") };
    const t0 = Math.min(...statements.map((s) => s.sentAt));
    const ms = (t: number) => Math.round(t - t0);
    const regions = result.timings
      .filter((t) => /Region$|^RelatedPosts$/.test(t.component))
      .sort((a, b) => a.doneAt - b.doneAt)
      .map((t) => `  ${String(ms(t.doneAt)).padStart(5)} ms  ${t.path.slice(-2).join(" > ")}`);
    console.info(`[blog reveal] /blog/${slug}, ${which} slow; answered: gate ${ms(at.gate)}, related ${ms(at.related)} ms\n${regions.join("\n")}`);

    // Wave 2: Keep reading starts once the gate answered (never beside it), and right then.
    const relatedSent = statements.filter((s) => readOf.get(s.sql) === "related").map((s) => s.sentAt);
    assert.ok(Math.min(...relatedSent) >= at.gate, `Keep reading starts after the gate answered (sent at ${relatedSent.map(ms).join(", ")} ms, the gate at ${ms(at.gate)} ms)`);
    assert.ok(Math.max(...relatedSent) < at.gate + FAST, `Keep reading starts as the gate answers (sent at ${relatedSent.map(ms).join(", ")} ms)`);

    const failures: string[] = [];
    const own = { gate: GATE_REGIONS, related: RELATED_REGIONS };
    for (const read of ["gate", "related"] as const) {
      const other = read === "gate" ? "related" : "gate";
      for (const name of own[read]) {
        const times = doneAt(result.timings, name);
        assert.ok(times.length > 0, `${name} rendered`);
        for (const done of times) {
          if (done < at[read]) failures.push(`${name} completed at ${ms(done)} ms, before its own read answered (${ms(at[read])} ms)`);
          // Its region must not wait for the other read when that one is the slow one (Keep reading waits
          // for the gate by design: wave 2).
          if (other === which && read === "gate" && done >= at[other]) failures.push(`${name} completed at ${ms(done)} ms, after the ${other} read answered (${ms(at[other])} ms)`);
        }
      }
    }
    assert.deepEqual(failures, [], "each region completes when its own read answers");
  });
}
