// EACH REGION STREAMS AS SOON AS ITS OWN DATA IS READY, on the nomination page. The route's real
// server render (`_render.ts`, as in `nominationWaves.pglite.ts`) for an uncached first visit, signed
// in, over the live client against the demo database on the wire (`_wire.ts`), with each read's
// round trip set apart so the moment a region completes tells which reads it waited for:
//
//   the entity statement (core + og facts), content   500 ms
//   section pages + `pledge_saving_enabled`           1100 ms
//   live bundle + activity feed                       1700 ms
//   the viewer's own row                              2300 ms
//
// Two waves (docs/playbooks/services.md §4): the entity statement and the viewer's start at once (wave
// 1); content, section pages, the saving switch, live and the activity feed start once the entity has
// settled (wave 2), each then taking its own round trip. So a region whose own reads are `core` completes
// at ~500 ms, on wave 1 alone; one that completes at ~1600 ms waited for the section pages statement (the
// beneficiary, Voices, Shape, Key Catalysts, Updates), at ~2200 for the live one, at ~2300 for the
// viewer's. A region's completion is its server
// component's `doneAt` (`RenderOutcome.timings`): its output walked to the end, the `<Suspense>`
// boundaries below it left out, i.e. when Fizz could reveal it. `check:reveal` measures the same
// thing on a real response (scripts/check-reveal.mjs).
//
// The pair is one whose show takes pledges (so the page model reads the beneficiary, in the section
// pages statement, and the saving switch). `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb } from "@/db/client";
import { identityToken } from "@/utils/serverIdentity";
import { serveOverTcp, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderRequest, type ComponentTiming } from "./_render";

/**
 * The regions await only what they render (perf/nomination-data-path-m). Before, on 0e8712418 (#2555),
 * ms from the first read sent: core answered 515, beneficiary 1328 (saving switch 1345), live 1992,
 * viewer 2640; HeroRegion, NavRegion, BreadcrumbsRegion, HeadRegion completed at 1420 and
 * SkeletonFitEntityRegion at 1370: after the beneficiary + saving-switch reads (the page model's gate),
 * not after `core`. Set to false to see a regression reported as a TODO instead of a failure.
 */
const UNGATED = true;

const LATENCY = { core: 500, sectionPages: 1100, live: 1700, viewer: 2300 } as const;
type Tier = Exclude<keyof typeof LATENCY, "core">;
/** The server components the gate assertions read: the cached regions (entity / content tier). */
const CACHED_REGIONS = [
  "HeroRegion",
  "NavRegion",
  "BreadcrumbsRegion",
  "HeadRegion",
  "SkeletonFitEntityRegion",
  "SkeletonFitContentRegion",
  "SectionsRegion",
  "PulseRegion",
] as const;
/** Entity regions: they render from `core` alone. The nav and the entity skeleton fit show pledging
 *  (the Pledges pill and button, the pledges slot), so they await `pledgeReady` too (the page model). */
const CORE_REGIONS = ["HeroRegion", "BreadcrumbsRegion", "HeadRegion"] as const;
/** What paints the top from wave 1 alone (the head's JSON-LD also reads the content statement's stats). */
const HERO_REGIONS = ["HeroRegion", "BreadcrumbsRegion"] as const;

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };
type Row = Record<string, any>;

let served: ServedPglite;
/** SQL text → the slow tier it belongs to, and `core`'s own statements (filled before the measured render). */
const tierOf = new Map<string, Tier>();
const coreSql = new Set<string>();
/** The content statement's (default round trip; wave 2). */
const contentSql = new Set<string>();
let route: { root: Module; app: Module; page: Module };
let pair: { podcastSlug: string; nomineeSlug: string; signerId: string; email: string; cookie: string };

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, {
    latencyMs: LATENCY.core,
    latencyFor: (text) => {
      const tier = tierOf.get(text);
      return tier ? LATENCY[tier] : undefined;
    },
  });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "nomination-reveal-test";
  // A pool too large to queue anything: a read waits for the code's own awaits, never for a free connection.
  ((await getDb()) as unknown as { $client: { options: { max: number } } }).$client.options.max = 100;

  const { rows } = (await demo.execute(sql`
    select p.slug as podcast_slug, n.slug as nominee_slug, min(s.signer_id::text) as signer_id
    from nomination_signatures s join podcasts p on p.id = s.podcast_id join profiles n on n.id = s.nominee_profile_id
    where (p.page_config ->> 'pledge_enabled')::boolean and n.slug is not null and s.signer_id is not null and s.email is not null
    group by 1, 2 order by count(*) desc, 1, 2 limit 1`)) as unknown as { rows: Row[] };
  assert.ok(rows[0], "the demo has a pair on a show that takes pledges");
  const { rows: signer } = (await demo.execute(sql`
    select email from nomination_signatures where signer_id = ${rows[0].signer_id} and email is not null limit 1`)) as unknown as { rows: Row[] };
  const email = signer[0].email as string;
  pair = {
    podcastSlug: rows[0].podcast_slug,
    nomineeSlug: rows[0].nominee_slug,
    signerId: rows[0].signer_id,
    email,
    cookie: `dlogos_user=${encodeURIComponent(identityToken({ id: rows[0].signer_id, email, x_handle: null }))}`,
  };

  installServerRender();
  route = {
    root: require("@/app/layout"),
    app: require("@/app/(app)/layout"),
    page: require("@/app/(app)/podcasts/[slug]/guests/[xHandle]/page"),
  };
  // Each slow read's SQL, from the loader run alone (outside a render, `cache()` runs it afresh).
  const loaders = require("@/app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/loaders");
  const sectionPages = require("@/app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/loaders/sectionPages");
  const { podcastSlug: p, nomineeSlug: n } = pair;
  const reads: Array<[Tier | "core" | "content", () => Promise<unknown>]> = [
    ["core", () => loaders.loadNominationCore(p, n)],
    ["content", () => loaders.loadNominationContent(p, n)],
    ["sectionPages", () => sectionPages.loadSectionPages(p, n)],
    ["sectionPages", () => loaders.loadPledgeSavingEnabled()],
    ["live", () => loaders.loadNominationLive(p, n)],
    ["live", () => loaders.loadNominationActivity(p, n)],
    ["viewer", () => loaders.loadNominationViewer(p, n, pair.signerId, pair.email)],
  ];
  const log = console.log;
  console.log = () => undefined;
  try {
    for (const [tier, read] of reads) {
      const { statements } = await served.record(read);
      assert.ok(statements.length > 0, `the ${tier} read sends a statement`);
      for (const s of statements) {
        if (tier === "core") coreSql.add(s.sql);
        else if (tier === "content") contentSql.add(s.sql);
        else tierOf.set(s.sql, tier);
      }
    }
  } finally {
    console.log = log;
  }
  for (const text of Array.from(coreSql)) assert.ok(!tierOf.has(text), "a core statement is not also a slow tier's");
  // One unmeasured visit: the modules a render requires lazily are compiled here, not while a measured wave waits.
  await visit();
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

/** One uncached first visit, signed in, as Next renders it for a browser. */
async function visit() {
  const props = { params: Promise.resolve({ slug: pair.podcastSlug, xHandle: pair.nomineeSlug }), searchParams: Promise.resolve({}) };
  const tree = createElement(route.root.default, { params: props.params }, createElement(route.app.default, { params: props.params }, createElement(route.page.default, props)));
  const log = console.log;
  console.log = () => undefined;
  try {
    return await served.record(() =>
      renderRequest({ cookie: pair.cookie }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)]),
    );
  } finally {
    console.log = log;
  }
}

/** Every completion of `component` (a region may render twice: the signed-out slot and the viewer hole). */
const doneAt = (timings: ComponentTiming[], component: string) => timings.filter((t) => t.component === component).map((t) => t.doneAt);

test(
  "an uncached first visit: each cached region completes when its own reads answer (the entity statement: hero, breadcrumbs, head; never the live or viewer reads)",
  UNGATED ? {} : { todo: "the regions are gated on the page model (core + beneficiary + saving switch): helper M flips UNGATED" },
  async () => {
    const { result, statements, lateMs } = await visit();
    assert.deepEqual(
      result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
      [],
      "no region failed",
    );
    assert.deepEqual(result.signals, [], "the pair renders (no notFound / redirect)");
    // Late answers (PGlite busy on a loaded machine) blur the tiers; half the core-to-beneficiary gap still tells them apart.
    assert.ok(lateMs < (LATENCY.sectionPages - LATENCY.core) / 2, `every answer near its round trip (late by ${lateMs.toFixed(0)} ms)`);

    // When each read answered (the first statement of its tier to complete), and the wave's start (t0).
    const tierOfStatement = (text: string) => tierOf.get(text) ?? (coreSql.has(text) ? "core" : contentSql.has(text) ? "content" : "layout");
    const answered = (tier: string) => Math.min(...statements.filter((s) => tierOfStatement(s.sql) === tier).map((s) => s.doneAt));
    const t0 = Math.min(...statements.map((s) => s.sentAt));
    const at = { core: answered("core"), content: answered("content"), sectionPages: answered("sectionPages"), live: answered("live"), viewer: answered("viewer") };
    for (const [tier, ms] of Object.entries(at)) assert.ok(Number.isFinite(ms), `the render sent the ${tier} read`);
    const ms = (t: number) => Math.round(t - t0);

    // The timeline: every read, then every region and section component, by completion.
    const reads = statements.map((s) => {
      const span = `${ms(s.sentAt)}-${ms(s.doneAt)}`.padStart(11);
      return `  ${span} ms  ${tierOfStatement(s.sql).padEnd(12)} ${s.sql.replace(/\s+/g, " ").trim().slice(0, 70)}`;
    });
    const regionish = /Region$|Section$|^Live|^ViewerActionHost$|^Hole$/;
    const regions = result.timings
      .filter((t) => regionish.test(t.component))
      .sort((a, b) => a.doneAt - b.doneAt)
      .map((t) => `  ${String(ms(t.doneAt)).padStart(5)} ms  ${t.path.slice(-3).join(" > ")}`);
    console.info(
      `[reveal] /podcasts/${pair.podcastSlug}/guests/${pair.nomineeSlug}, signed in; round trips ${JSON.stringify(LATENCY)} ms; ` +
        `answered: core ${ms(at.core)}, section pages ${ms(at.sectionPages)}, live ${ms(at.live)}, viewer ${ms(at.viewer)} ms (from the first read sent)\n` +
        `reads (sent-done):\n${reads.join("\n")}\nregions (complete at):\n${regions.join("\n")}`,
    );

    // Wave 1: the entity and the viewer's start at once; wave 2 once the entity has answered, and right then.
    const sentOf = (tier: string) => statements.filter((s) => tierOfStatement(s.sql) === tier).map((s) => s.sentAt);
    assert.ok(Math.max(...sentOf("viewer")) < at.core, `the viewer's statement starts in wave 1, beside the entity (sent at ${sentOf("viewer").map(ms).join(", ")} ms)`);
    for (const tier of ["content", "sectionPages", "live"]) {
      const sent = sentOf(tier);
      assert.ok(Math.min(...sent) >= at.core, `the ${tier} read starts after wave 1 settled (sent at ${sent.map(ms).join(", ")} ms, core answered at ${ms(at.core)} ms)`);
      assert.ok(Math.max(...sent) < at.core + LATENCY.core, `the ${tier} read starts as wave 1 settles (sent at ${sent.map(ms).join(", ")} ms)`);
    }

    const failures: string[] = [];
    // The hero completes on wave 1 alone: before any wave-2 read answers.
    for (const name of HERO_REGIONS) {
      for (const done of doneAt(result.timings, name)) {
        if (done >= at.content) failures.push(`${name} completed at ${ms(done)} ms, after the first wave-2 read answered (content, ${ms(at.content)} ms; core: ${ms(at.core)} ms)`);
      }
    }
    for (const name of CORE_REGIONS) {
      for (const done of doneAt(result.timings, name)) {
        if (done >= at.sectionPages) failures.push(`${name} completed at ${ms(done)} ms, after the section pages statement answered (${ms(at.sectionPages)} ms; core: ${ms(at.core)} ms)`);
      }
    }
    const liveOrViewer = Math.min(at.live, at.viewer);
    for (const name of CACHED_REGIONS) {
      const times = doneAt(result.timings, name);
      assert.ok(times.length > 0, `${name} rendered`);
      for (const done of times) {
        if (done >= liveOrViewer) failures.push(`${name} completed at ${ms(done)} ms, after the live or viewer read answered (${ms(liveOrViewer)} ms)`);
      }
    }
    assert.deepEqual(failures, [], "each cached region completes when its own reads answer");
  },
);
