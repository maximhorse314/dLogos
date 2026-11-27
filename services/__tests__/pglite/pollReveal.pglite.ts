// EACH REGION STREAMS AS SOON AS ITS OWN READ ANSWERS, on a poll's page. The route's real server render
// (`_render.ts`, as in `pollWaves.pglite.ts`) for an uncached first visit, signed in, over the live
// client against the demo database on the wire (`_wire.ts`), with each read's round trip set apart, so
// the moment a region completes tells which reads it waited for. The page has four reads, all keyed by
// the slug, in two waves (docs/playbooks/services.md §4): the poll (the gate: head, subject line, card)
// and the viewer's votes first; its related polls and the live counts once the gate has settled. Two
// visits with the round trips in opposite orders: a region that completes before every read that answers
// after its own waited for none of them, so the two orders together show every region waits for its own
// read only (a wave-2 read answers after the gate by construction). A region's completion is its server component's
// `doneAt` (`RenderOutcome.timings`): its output walked to the end, the boundaries below it left out,
// i.e. when Fizz could reveal it. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb } from "@/db/client";
import { DEMO_POLL_SLUGS } from "@/mocks/demo/fixtures/polls";
import { identityToken } from "@/utils/serverIdentity";
import { serveOverTcp, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderRequest, type ComponentTiming } from "./_render";

type Tier = "gate" | "related" | "live" | "viewer";
/** The two orders (ms per round trip). Before perf/poll-data-path the related polls waited for the
 *  gate, the live hole for both, and the viewer hole sat inside the live hole. */
const ORDERS: Array<Record<Tier, number>> = [
  { gate: 500, related: 1100, live: 1700, viewer: 2300 },
  { viewer: 500, live: 1100, related: 1700, gate: 2300 },
];
/** The regions and the read each shows. */
const REGIONS: Array<[component: string, tier: Tier]> = [
  ["HeadRegion", "gate"],
  ["CardFitRegion", "gate"],
  ["RelatedFitRegion", "related"],
  ["SubjectRegion", "gate"],
  ["CardRegion", "gate"],
  ["RelatedPolls", "related"],
  ["LiveNumbers", "live"],
  ["Hole", "viewer"],
];

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };

const SLUG = DEMO_POLL_SLUGS.top;
let served: ServedPglite;
let order: Record<Tier, number> = ORDERS[0];
/** SQL text → the read it belongs to (the og chain's statements count as the gate's: no region shows them). */
const tierOf = new Map<string, Tier>();
let route: { root: Module; app: Module; page: Module };
let cookie = "";

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, {
    latencyMs: 500,
    latencyFor: (text) => {
      const tier = tierOf.get(text);
      return tier ? order[tier] : undefined;
    },
  });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "poll-reveal-test";
  // A pool too large to queue anything: a read waits for the code's own awaits, never for a free connection.
  ((await getDb()) as unknown as { $client: { options: { max: number } } }).$client.options.max = 100;

  const { rows } = (await demo.execute(sql`
    select p.id, p.email from poll_votes v join polls on polls.id = v.poll_id join profiles p on p.id = v.profile_id
    where polls.slug = ${SLUG} and p.email is not null order by p.id limit 1`)) as unknown as { rows: Array<{ id: string; email: string }> };
  assert.ok(rows[0], "a fan with an address voted on the demo's top poll");
  cookie = `dlogos_user=${encodeURIComponent(identityToken({ id: rows[0].id, email: rows[0].email, x_handle: null }))}`;

  installServerRender();
  route = { root: require("@/app/layout"), app: require("@/app/(app)/layout"), page: require("@/app/(app)/polls/[slug]/page") };
  // Each read's SQL, from its loader run alone (outside a render, `cache()` runs it afresh).
  const loaders = require("@/app/(app)/polls/[slug]/_lib/loaders");
  const og = require("@/app/_shared/share/ogImage");
  const reads: Array<[Tier, () => Promise<unknown>]> = [
    ["gate", () => loaders.loadPollGate(SLUG)],
    ["gate", () => og.startOgPage({ page: "poll", ids: { poll: SLUG } })],
    ["related", () => loaders.loadRelated(SLUG)],
    ["live", () => loaders.loadPollLive(SLUG)],
    ["viewer", () => loaders.loadViewerVotes(SLUG, rows[0].id)],
  ];
  const log = console.log;
  console.log = () => undefined;
  try {
    for (const [tier, read] of reads) {
      const { statements } = await served.record(read);
      assert.ok(statements.length > 0, `the ${tier} read sends a statement`);
      for (const s of statements) {
        assert.ok(!tierOf.has(s.sql) || tierOf.get(s.sql) === tier, `a ${tier} statement is not also another read's`);
        tierOf.set(s.sql, tier);
      }
    }
  } finally {
    console.log = log;
  }
  await visit(); // compiles what a render requires lazily, outside the measured visits
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

/** One uncached first visit, signed in, as Next renders it for a browser. */
async function visit() {
  const props = { params: Promise.resolve({ slug: SLUG }) };
  const tree = createElement(route.root.default, { params: props.params }, createElement(route.app.default, { params: props.params }, createElement(route.page.default, props)));
  const log = console.log;
  console.log = () => undefined;
  try {
    return await served.record(() => renderRequest({ cookie }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)]));
  } finally {
    console.log = log;
  }
}

const doneAt = (timings: ComponentTiming[], component: string) => timings.filter((t) => t.component === component).map((t) => t.doneAt);

for (const [i, latency] of Array.from(ORDERS.entries())) {
  const label = Object.entries(latency).map(([tier, ms]) => `${tier} ${ms}`).join(", ");
  test(`an uncached first visit, round trips ${label} ms: each region completes before every read that answers after its own`, async () => {
    order = ORDERS[i];
    const { result, statements, lateMs } = await visit();
    assert.deepEqual(result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`), [], "no region failed");
    assert.deepEqual(result.signals, [], "the poll renders (no notFound / redirect)");
    assert.ok(lateMs < 600 / 2, `every answer near its round trip (late by ${lateMs.toFixed(0)} ms)`);

    // When each read answered (its first statement to complete), from the first statement sent.
    const t0 = Math.min(...statements.map((s) => s.sentAt));
    const answered = Object.fromEntries(
      (Object.keys(latency) as Tier[]).map((tier) => [tier, Math.min(...statements.filter((s) => tierOf.get(s.sql) === tier).map((s) => s.doneAt))]),
    ) as Record<Tier, number>;
    for (const [tier, at] of Object.entries(answered)) assert.ok(Number.isFinite(at), `the render sent the ${tier} read`);
    const ms = (t: number) => Math.round(t - t0);
    console.info(
      `[reveal] /polls/${SLUG}, signed in; answered: ${Object.entries(answered).map(([tier, at]) => `${tier} ${ms(at)}`).join(", ")} ms\n` +
        REGIONS.map(([name]) => `  ${name.padEnd(14)} ${doneAt(result.timings, name).map(ms).join(", ")} ms`).join("\n"),
    );

    // Wave 1 (the gate, the viewer's votes) at once; wave 2 (related, live) once the gate answered, and right then.
    const sentOf = (tier: Tier) => statements.filter((s) => tierOf.get(s.sql) === tier).map((s) => s.sentAt);
    assert.ok(Math.max(...sentOf("viewer")) < answered.gate, `the viewer's votes start in wave 1 (sent at ${sentOf("viewer").map(ms).join(", ")} ms)`);
    for (const tier of ["related", "live"] as const) {
      const sent = sentOf(tier);
      assert.ok(Math.min(...sent) >= answered.gate, `the ${tier} read starts after wave 1 settled (sent at ${sent.map(ms).join(", ")} ms, the gate answered at ${ms(answered.gate)} ms)`);
      assert.ok(Math.max(...sent) < answered.gate + 300, `the ${tier} read starts as wave 1 settles (sent at ${sent.map(ms).join(", ")} ms)`);
    }

    const failures: string[] = [];
    for (const [name, tier] of REGIONS) {
      const times = doneAt(result.timings, name);
      assert.ok(times.length > 0, `${name} rendered`);
      assert.ok(Math.max(...times) >= answered[tier], `${name} completes after its own read (${tier}) answers`);
      for (const other of Object.keys(latency) as Tier[]) {
        if (answered[other] <= answered[tier]) continue;
        for (const done of times) if (done >= answered[other]) failures.push(`${name} (${tier}) completed at ${ms(done)} ms, after the ${other} read answered (${ms(answered[other])} ms)`);
      }
    }
    assert.deepEqual(failures, [], "each region waits for its own read only");
  });
}
