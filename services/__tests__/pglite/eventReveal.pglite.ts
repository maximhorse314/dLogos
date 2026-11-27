// EACH REGION STREAMS AS SOON AS ITS OWN DATA IS READY, on the event pages. The routes' real server render
// (`_render.ts`, as in `eventWaves.pglite.ts`) for an uncached first visit over the live client against the demo
// database on the wire (`_wire.ts`), with the query string answering long after the show's gate (as request data
// does: a prerender never has it, so a region that awaits it saves only its skeleton, docs/playbooks/page.md §2):
//
//   the gate 500 ms per round trip; `searchParams` resolves at QUERY_AT, well after the gate answered
//
// A form page's region (header, stage and the form: `?preview=` is read in the browser) reads no row: it must
// complete before the query string and without the gate. A responses page, signed in as the show's manager with
// the list answering later than the gate (LIST_MS): the heading completes on the gate alone, the list starts beside
// the gate (one wave), and the viewer hole completes on the list and the query string (`?view=`). A region's
// completion is its server component's `doneAt` (`RenderOutcome.timings`): its output walked to the end, the
// `<Suspense>` boundaries below it left out, i.e. when Fizz could reveal it. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb } from "@/db/client";
import { identityToken } from "@/utils/serverIdentity";
import { serveOverTcp, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderRequest } from "./_render";
import { DEBATE, EVENT_SLUG, MANAGER_EMAIL, seedEventShow } from "./_eventShow";

const LATENCY_MS = 500;
/** When the query string resolves, from the visit's start: past the gate's answer (one round trip each way). */
const QUERY_AT = 3000;
/** The responses list's round trip on a responses page: after the gate's. */
const LIST_MS = 1100;

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };
/** A form page: its region, and no component that reads the query string on the server. */
type Page = { name: string; module: Module; params: Record<string, string>; region: string };
type ResponsesPage = { name: string; module: Module; params: Record<string, string> };

let served: ServedPglite;
let layouts: { root: Module; app: Module };
let pages: Page[] = [];
let responsesPages: ResponsesPage[] = [];
/** The gate's statement, from its loader run alone (outside a render, `cache()` runs it afresh). */
let gateSql = "";
const LIST = /"podcast_form_responses"/;
let managerCookie = "";

before(async () => {
  const demo = await getDemoDb();
  await seedEventShow(demo);
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS, latencyFor: (text) => (LIST.test(text) ? LIST_MS : undefined) });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "event-reveal-test";
  managerCookie = `dlogos_user=${encodeURIComponent(identityToken({ id: "00000000-0000-4000-8000-00000000e001", email: MANAGER_EMAIL, x_handle: null }))}; dlogos_signed_in=1`;
  // A pool too large to queue anything: a read waits for the code's own awaits, never for a free connection.
  ((await getDb()) as unknown as { $client: { options: { max: number } } }).$client.options.max = 100;

  installServerRender();
  layouts = { root: require("@/app/layout"), app: require("@/app/(app)/layout") };
  const eventKey = DEBATE.path.slice("events/".length);
  const form = { region: "EventFormRegion" };
  pages = [
    { name: "/live", module: require("@/app/(app)/podcasts/[slug]/live/page"), params: { slug: EVENT_SLUG }, ...form },
    { name: `/events/${eventKey}`, module: require("@/app/(app)/podcasts/[slug]/events/[eventKey]/page"), params: { slug: EVENT_SLUG, eventKey }, ...form },
  ];
  responsesPages = [
    { name: "/live/responses", module: require("@/app/(app)/podcasts/[slug]/live/responses/page"), params: { slug: EVENT_SLUG } },
    { name: `/events/${eventKey}/responses`, module: require("@/app/(app)/podcasts/[slug]/events/[eventKey]/responses/page"), params: { slug: EVENT_SLUG, eventKey } },
  ];
  const { loadPodcast } = require("@/app/(app)/podcasts/[slug]/_lib/loaders");
  const { statements } = await served.record(() => loadPodcast(EVENT_SLUG));
  assert.equal(statements.length, 1, "the gate is one statement");
  gateSql = statements[0].sql;
  for (const page of [...pages, ...responsesPages]) await visit(page, 0, managerCookie); // compiles the lazily required modules outside a measured visit
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

/** One uncached first visit; the query string resolves `queryAt` ms after it starts. */
async function visit(page: { module: Module; params: Record<string, string> }, queryAt: number, cookie = "") {
  let resolvedAt = 0;
  const searchParams = new Promise<Record<string, string>>((resolve) =>
    setTimeout(() => {
      resolvedAt = performance.now();
      resolve({});
    }, queryAt),
  );
  const props = { params: Promise.resolve(page.params), searchParams };
  const tree = createElement(layouts.root.default, {}, createElement(layouts.app.default, {}, createElement(page.module.default, props)));
  const log = console.log;
  console.log = () => undefined;
  try {
    const report = await served.record(() => renderRequest({ cookie }, () => [asRoot("generateMetadata", () => page.module.generateMetadata?.(props)), asRoot("page", () => tree)]));
    return { ...report, resolvedAt };
  } finally {
    console.log = log;
  }
}

test("each form page: the region completes without a read and before the query string", async () => {
  const failures: string[] = [];
  for (const page of pages) {
    const startedAt = performance.now();
    const { result, statements, lateMs, resolvedAt } = await visit(page, QUERY_AT);
    assert.deepEqual(result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`), [], "no region failed");
    assert.deepEqual(result.signals, [], `${page.name} renders (no notFound)`);
    assert.ok(lateMs < LATENCY_MS / 2, `every answer near its round trip (late by ${lateMs.toFixed(0)} ms)`);
    const doneAt = (component: string) => result.timings.filter((t) => t.component === component).map((t) => t.doneAt);
    const region = doneAt(page.region);
    if (!region.length) failures.push(`${page.name}: ${page.region} did not render`);
    if (statements.some((s) => s.sql === gateSql)) failures.push(`${page.name}: the form page read the show's gate`);
    if (doneAt("EventFormHole").length) failures.push(`${page.name}: a query-string hole rendered on the server`);
    // Nothing awaits the query string here, so the visit can end before it resolves: compare with when it would.
    const queryAt = resolvedAt || startedAt + QUERY_AT;
    console.info(`[event reveal] ${page.name}: no gate; ${page.region} ${region.map((t) => Math.round(t - startedAt)).join(", ")} ms, query string ${Math.round(queryAt - startedAt)} ms`);
    for (const done of region) {
      if (done >= queryAt) failures.push(`${page.name}: ${page.region} completed after the query string`);
    }
  }
  assert.deepEqual(failures, [], "each region completes when its own read answers");
});

test("each responses page, signed in: the heading on the gate, the list beside it, the viewer hole on the list and the query string", async () => {
  const failures: string[] = [];
  for (const page of responsesPages) {
    const { result, statements, lateMs, resolvedAt } = await visit(page, QUERY_AT, managerCookie);
    assert.deepEqual(result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`), [], "no region failed");
    assert.deepEqual(result.signals, [], `${page.name} renders (no notFound)`);
    assert.ok(lateMs < LATENCY_MS / 2, `every answer near its round trip (late by ${lateMs.toFixed(0)} ms)`);
    const t0 = Math.min(...statements.map((s) => s.sentAt));
    const ms = (t: number) => Math.round(t - t0);
    const list = statements.filter((s) => LIST.test(s.sql));
    assert.equal(list.length, 1, "the list read runs once");
    const gateAt = Math.max(...statements.filter((s) => s.sql === gateSql).map((s) => s.doneAt));
    const listAt = list[0].doneAt;
    const doneAt = (component: string) => result.timings.filter((t) => t.component === component).map((t) => t.doneAt);
    const head = doneAt("EventResponsesHead");
    const hole = doneAt("Hole");
    console.info(
      `[event reveal] ${page.name} (manager): gate ${ms(gateAt)} ms, list sent ${ms(list[0].sentAt)} and answered ${ms(listAt)} ms, query string ${ms(resolvedAt)} ms; heading ${head.map(ms).join(", ")} ms, viewer hole ${hole.map(ms).join(", ")} ms`,
    );
    if (list[0].sentAt - t0 > LATENCY_MS / 2) failures.push(`${page.name}: the list was sent at ${ms(list[0].sentAt)} ms, not beside the gate`);
    if (head.length !== 1) failures.push(`${page.name}: the heading rendered ${head.length} times`);
    for (const done of head) {
      if (done < gateAt) failures.push(`${page.name}: the heading completed at ${ms(done)} ms, before the gate (${ms(gateAt)} ms)`);
      if (done >= listAt) failures.push(`${page.name}: the heading completed at ${ms(done)} ms, after the list (${ms(listAt)} ms)`);
    }
    if (hole.length !== 1) failures.push(`${page.name}: ${hole.length} viewer holes rendered`);
    for (const done of hole) if (done < Math.max(listAt, resolvedAt)) failures.push(`${page.name}: the viewer hole completed at ${ms(done)} ms, before the list and the query string`);
  }
  assert.deepEqual(failures, [], "each region completes when its own read answers");
});
