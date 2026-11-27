// WAVES PER REQUEST on the event pages (`/podcasts/[slug]/live`, `/events/[eventKey]`, and each one's
// `/responses`). The routes' real server render (`_render.ts`): the root and app layouts, the page and
// `generateMetadata` beside them, for an uncached first visit (every `"use cache"` read runs), over the live
// client (node-postgres, the pool at the transaction pooler's size) against the demo database on the wire
// (`_wire.ts`, 500 ms per round trip), signed out and signed in. The responses pages' viewer hole (the list,
// read on the server in the page's own response) as the host, an admin, a stranger and a signed-out visitor.
// A wave is one sequential round trip on the request's critical path. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb, KEEP_OPEN, poolOptions } from "@/db/client";
import { identityToken } from "@/utils/serverIdentity";
import { formatWaves, serveOverTcp, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderRequest } from "./_render";
import { DEBATE, EVENT_SLUG, MANAGER_EMAIL, STAFF_EMAIL, seedEventShow } from "./_eventShow";

/**
 * At most ONE wave: a form page reads no row (the event is a constant, the submit finds the show by its slug);
 * a responses page reads the show's gate (cached, by the slug) and, for a signed-in viewer, the viewer hole's
 * list beside it (it finds the show by its slug and checks access in its own statement).
 */
const MAX_WAVES = 1;
/** A form page's own statements in its first wave (a warm server has the layouts' reads cached): none (the show's gate until 2026-10-22). */
const FORM_FIRST_WAVE = 0;
/**
 * A responses page's own first wave, per viewer: the gate, and the list for anyone signed in. History: the
 * list was a Server Action after hydration until 2026-10-22 (one wave of its own, the same two statements);
 * 3 waves for a manager before 2026-10-21 (gate → manager check → list, each keyed by the gate's id).
 */
const RESPONSES = { manager: 2, staff: 2, stranger: 2, signedOut: 1 } as const;
const LATENCY_MS = 500;
const ATTEMPTS = 3;

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };
type Page = { name: string; module: Module; params: Record<string, string>; kind: "form" | "responses" };

let served: ServedPglite;
let pool: Pool & { options: { max: number }; totalCount: number };
const APP_POOL = poolOptions("postgres://u@pooler.test:6543/postgres").max;
let layouts: { root: Module; app: Module };
let pages: Page[] = [];
const layoutSql = new Set<string>();
const cookies: Record<"manager" | "staff" | "stranger", string> = { manager: "", staff: "", stranger: "" };

const cookieOf = (id: string, email: string) => `dlogos_user=${encodeURIComponent(identityToken({ id, email, x_handle: null }))}; dlogos_signed_in=1`;

before(async () => {
  const demo = await getDemoDb();
  await seedEventShow(demo);
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs: LATENCY_MS });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  pool = ((await getDb()) as unknown as { $client: typeof pool }).$client;
  pool.options.max = APP_POOL;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "event-waves-test";
  cookies.manager = cookieOf("00000000-0000-4000-8000-00000000e001", MANAGER_EMAIL);
  cookies.staff = cookieOf("00000000-0000-4000-8000-00000000e002", STAFF_EMAIL);
  cookies.stranger = cookieOf("00000000-0000-4000-8000-00000000e003", "stranger@example.com");

  installServerRender();
  layouts = { root: require("@/app/layout"), app: require("@/app/(app)/layout") };
  const eventKey = DEBATE.path.slice("events/".length);
  pages = [
    { name: "/live", module: require("@/app/(app)/podcasts/[slug]/live/page"), params: { slug: EVENT_SLUG }, kind: "form" },
    { name: "/live/responses", module: require("@/app/(app)/podcasts/[slug]/live/responses/page"), params: { slug: EVENT_SLUG }, kind: "responses" },
    { name: `/events/${eventKey}`, module: require("@/app/(app)/podcasts/[slug]/events/[eventKey]/page"), params: { slug: EVENT_SLUG, eventKey }, kind: "form" },
    { name: `/events/${eventKey}/responses`, module: require("@/app/(app)/podcasts/[slug]/events/[eventKey]/responses/page"), params: { slug: EVENT_SLUG, eventKey }, kind: "responses" },
  ];
  for (const page of pages) await visit(page, ""); // compiles the lazily required modules outside a measured visit
  const shell = createElement(layouts.root.default, {}, createElement(layouts.app.default, {}, null));
  await quietly(async () => {
    for (const cookie of ["", cookies.manager]) {
      const { statements } = await served.record(() => renderRequest({ cookie }, () => [asRoot("layouts", () => shell)]));
      for (const st of statements) layoutSql.add(st.sql);
    }
  });
});

after(async () => {
  await pool.end();
  await served.close();
});

async function quietly<T>(work: () => Promise<T>): Promise<T> {
  const log = console.log;
  console.log = () => undefined;
  try {
    return await work();
  } finally {
    console.log = log;
  }
}

/** One uncached first visit, as Next renders it for a browser: the layouts around the page, the metadata beside them. */
function visit(page: Page, cookie: string) {
  const props = { params: Promise.resolve(page.params), searchParams: Promise.resolve({}) };
  const tree = createElement(layouts.root.default, {}, createElement(layouts.app.default, {}, createElement(page.module.default, props)));
  return quietly(() =>
    served.record(() => renderRequest({ cookie }, () => [asRoot("generateMetadata", () => page.module.generateMetadata?.(props)), asRoot("page", () => tree)])),
  );
}

/** A measurement whose answers all came back within half their round trip (a loaded machine is measured again). */
async function exact<T extends { lateMs: number }>(measure: () => Promise<T>): Promise<T> {
  let report!: T;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    while (pool.totalCount > 0) await new Promise((r) => setTimeout(r, 250));
    report = await measure();
    if (report.lateMs < LATENCY_MS / 2) return report;
    console.info(`[event waves] attempt ${attempt}: an answer came back ${report.lateMs.toFixed(0)} ms late (machine load); measuring again`);
  }
  return report;
}

for (const signedIn of [false, true]) {
  test(`an uncached first visit to each event page, signed ${signedIn ? "in" : "out"}: at most one wave; a form page reads no row, a responses page the gate`, async () => {
    for (const page of pages) {
      const report = await exact(() => visit(page, signedIn ? cookies.manager : ""));
      console.info(`[event waves] ${page.name}, signed ${signedIn ? "in" : "out"}: ${formatWaves(report)}`);
      assert.deepEqual(report.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`), [], "no region failed");
      assert.deepEqual(report.result.signals, [], `${page.name} renders (no notFound)`);
      assert.ok(report.lateMs < LATENCY_MS / 2, `every answer within its round trip (late by ${report.lateMs.toFixed(0)} ms)`);
      assert.ok(report.waves <= MAX_WAVES, `${page.name}: ${report.waves} waves, at most ${MAX_WAVES}`);
      const own = report.statements.filter((st) => st.wave === 1 && !layoutSql.has(st.sql));
      const expected = isResponses(page) ? RESPONSES[signedIn ? "manager" : "signedOut"] : FORM_FIRST_WAVE;
      assert.equal(own.length, expected, `${page.name}: the page's own first wave is ${own.length} statements, expected ${expected}`);
      assert.ok(own.length <= KEEP_OPEN);
    }
  });
}

const isResponses = (page: Page) => page.kind === "responses";

test("each responses page, for every viewer: the list in the page's own response, one wave", async () => {
  for (const page of pages.filter(isResponses)) {
    for (const [who, cookie] of [["manager", cookies.manager], ["staff", cookies.staff], ["stranger", cookies.stranger], ["signedOut", ""]] as const) {
      const report = await exact(() => visit(page, cookie));
      console.info(`[event waves] ${page.name}, ${who}: ${formatWaves(report)}`);
      assert.deepEqual(report.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`), [], "the page rendered");
      assert.ok(report.waves <= MAX_WAVES, `${page.name}, ${who}: ${report.waves} waves, at most ${MAX_WAVES}`);
      const own = report.statements.filter((st) => !layoutSql.has(st.sql));
      assert.equal(own.length, RESPONSES[who], `${page.name}, ${who}: ${own.length} statements of its own`);
      const list = own.filter((st) => /"podcast_form_responses"/.test(st.sql));
      assert.equal(list.length, who === "signedOut" ? 0 : 1, `${page.name}, ${who}: the list read ${who === "signedOut" ? "never runs" : "runs once"}`);
    }
  }
});
