// EACH REGION STREAMS AS SOON AS ITS OWN DATA IS READY, on the podcast page. The route's real server
// render (`_render.ts`, as in `podcastWaves.pglite.ts`) for an uncached first visit, signed in, over the
// live client against the demo database on the wire (`_wire.ts`), with each statement's round trip set
// apart so the moment a region completes tells which reads it waited for:
//
//   the entity statement (the gate + og facts)   500 ms
//   the board                                    1500 ms
//   the sections                                 2500 ms
//   the episodes                                 3500 ms
//   live (counts, pledge line, activity)         4500 ms
//   the viewer's own row                         6500 ms  (wave 1: last to answer, past the live statement's ~5000)
//
// (a second apart: PGlite answers one statement at a time, and the sections statement alone can take a
// few hundred ms of it on a loaded machine)
//
// Two waves (docs/playbooks/services.md §4): the entity statement and the viewer's start at once (wave 1:
// `startPageReads`, the viewer holes); the board, sections, episodes and live statements start once the
// entity has settled (wave 2), each then taking its own round trip. So the hero, the nav, the section
// list's frame and the entity skeleton fit complete at ~500 ms, on wave 1 alone (the gate), the pledge
// line at ~2000 (the board), and each section when ITS statement answers: the board's (Guest
// Leaderboard, Featured Fans) at ~2000, the sections' (Spin, Swipe, Topics, Highlights) at ~3000, the
// episodes' (Featured Episode, Latest Episodes) at ~4000; only Kairon (a live hole) waits for the live
// reads, and no cached region waits for the viewer's. A region's completion is its server
// component's `doneAt` (`RenderOutcome.timings`): its output walked to the end, the `<Suspense>`
// boundaries below it left out, i.e. when Fizz could reveal it. `check:reveal` measures the same thing
// on a real response. Every section is shown on every show here (the layout read in SQL is
// `podcastLayout.pglite.ts`'s). `npm run test:pglite`. The nomination page's twin: `nominationReveal.pglite.ts`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb } from "@/db/client";
import { identityToken } from "@/utils/serverIdentity";
import { PODCAST_SECTION_MANIFEST } from "@/lib/podcast/sections";
import { serveOverTcp, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderRequest, type ComponentTiming } from "./_render";

const LATENCY = { entity: 500, board: 1500, sections: 2500, episodes: 3500, live: 4500, viewer: 6500 } as const;
type Tier = keyof typeof LATENCY;
/** The tier each section's body waits for (its own statement). */
const SECTION_TIER: Record<string, Tier> = {
  kairon: "live",
  spin: "sections",
  swipe: "sections",
  nominations: "board",
  shape: "sections",
  voices: "sections",
  spotlight: "episodes",
  episodes: "episodes",
  community: "board",
  share: "entity",
};
/** Wave 1: the top of the page's statements (every other starts once the entity has settled). */
const WAVE_1: readonly Tier[] = ["entity", "viewer"];
/** The cached regions that render from the gate alone (wave 1). */
const ENTITY_REGIONS = ["HeroRegion", "NavRegion", "SectionsRegion", "SkeletonFitEntityRegion"] as const;

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };
type Row = Record<string, any>;

let served: ServedPglite;
/** Each statement's tier, by what only it reads (the sections statement's text varies: Spin's pool lookup rides in it only while this instance's copy is stale). */
const TIER_MARK: Array<[Tier, RegExp]> = [
  // Before the entity's: the board reads `podcast_hosts` too (a guest host's appearance, P5).
  ["board", /as "voters"/],
  ["entity", /"podcast_hosts"/],
  ["sections", /"podcast_embedded_media"/],
  // Before the episodes': the viewer's statement reads the Featured Episode's row too (its saves).
  ["viewer", /"podcast_favorites"/],
  ["episodes", /"featured_order"/],
  ["live", /^select \(select count\(distinct "nominee_profile_id"\)/],
];
const tierOfSql = (text: string): Tier | undefined => TIER_MARK.find(([, re]) => re.test(text))?.[0];
let route: { root: Module; app: Module; page: Module };
let show: { slug: string; cookie: string; profileId: string; email: string };
let sectionOrder: string[] = [];

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, {
    latencyMs: LATENCY.entity,
    latencyFor: (text) => {
      const tier = tierOfSql(text);
      return tier ? LATENCY[tier] : undefined;
    },
  });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "podcast-reveal-test";
  // A pool too large to queue anything: a read waits for the code's own awaits, never for a free connection.
  ((await getDb()) as unknown as { $client: { options: { max: number } } }).$client.options.max = 100;

  // Every section shown (in the manifest's order) and both hero cards on.
  const sections = PODCAST_SECTION_MANIFEST.map((m, order) => ({ id: m.id, visible: true, order }));
  await demo.execute(sql`update podcasts set page_config = jsonb_set(
    jsonb_set(coalesce(page_config, '{}'::jsonb), '{sections}', ${JSON.stringify(sections)}::jsonb),
    '{hero}', coalesce(page_config -> 'hero', '{}'::jsonb) || '{"show_topics_questions": true, "show_top_fans": true}'::jsonb)`);
  const { rows } = (await demo.execute(sql`
    select p.id, p.slug from nomination_signatures s join podcasts p on p.id = s.podcast_id
    where s.signer_id is not null and s.email is not null
    group by 1, 2 order by count(*) desc, 2 limit 1`)) as unknown as { rows: Row[] };
  assert.ok(rows[0], "the demo has a show with signers");
  const { rows: signer } = (await demo.execute(sql`
    select signer_id, email from nomination_signatures
    where podcast_id = ${rows[0].id} and signer_id is not null and email is not null
    order by created_at limit 1`)) as unknown as { rows: Row[] };
  const { signer_id: profileId, email } = signer[0] as { signer_id: string; email: string };
  show = { slug: rows[0].slug, profileId, email, cookie: `dlogos_user=${encodeURIComponent(identityToken({ id: profileId, email, x_handle: null }))}` };

  installServerRender();
  route = {
    root: require("@/app/layout"),
    app: require("@/app/(app)/layout"),
    page: require("@/app/(app)/podcasts/[slug]/page"),
  };
  const loaders = require("@/app/(app)/podcasts/[slug]/_lib/loaders");
  // The show's sections in the order its layout renders them (the page model's).
  const { buildPodcastPageModel } = require("@/app/(app)/podcasts/[slug]/_lib/pageModel");
  const podcast = await loaders.loadPodcast(show.slug);
  const { listedSectionIds } = require("@/app/(app)/podcasts/[slug]/_lib/sectionRegistry");
  sectionOrder = listedSectionIds(buildPodcastPageModel({ podcast, routeSlug: show.slug }));
  // One unmeasured visit: the modules a render requires lazily are compiled here, not while a measured wave waits.
  await visit();
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

/** One uncached first visit, signed in, as Next renders it for a browser. */
async function visit() {
  const props = { params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve({}) };
  const tree = createElement(route.root.default, { params: props.params }, createElement(route.app.default, { params: props.params }, createElement(route.page.default, props)));
  const log = console.log;
  console.log = () => undefined;
  try {
    return await served.record(() => renderRequest({ cookie: show.cookie }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)]));
  } finally {
    console.log = log;
  }
}

const doneAt = (timings: ComponentTiming[], component: string) => timings.filter((t) => t.component === component).map((t) => t.doneAt);

test("an uncached first visit: the hero on wave 1 alone (the gate), the pledge line on the board, each section on its own statement, no cached region on the live or viewer reads", async () => {
  const { result, statements, lateMs } = await visit();
  assert.deepEqual(
    result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
    [],
    "no region failed",
  );
  assert.deepEqual(result.signals, [], "the show renders (no notFound / redirect)");
  assert.ok(lateMs < (LATENCY.board - LATENCY.entity) / 2, `every answer near its round trip (late by ${lateMs.toFixed(0)} ms)`);

  const tierOfStatement = (text: string): Tier | "other" => tierOfSql(text) ?? "other";
  const t0 = Math.min(...statements.map((s) => s.sentAt));
  const answered = (tier: Tier) => Math.min(...statements.filter((s) => tierOfStatement(s.sql) === tier).map((s) => s.doneAt));
  const at = Object.fromEntries((Object.keys(LATENCY) as Tier[]).map((tier) => [tier, answered(tier)])) as Record<Tier, number>;
  for (const [tier, ms] of Object.entries(at)) assert.ok(Number.isFinite(ms), `the render sent the ${tier} read`);
  for (const tier of Object.keys(LATENCY) as Tier[]) {
    const sent = statements.filter((s) => tierOfStatement(s.sql) === tier).map((s) => s.sentAt);
    const shown = sent.map((s) => Math.round(s - t0)).join(", ");
    if (WAVE_1.includes(tier)) assert.ok(Math.max(...sent) - t0 < LATENCY.entity, `the ${tier} read started in wave 1 (sent at ${shown} ms)`);
    else {
      // Wave 2: after the entity statement answered (never beside it), and right then (never after another read).
      assert.ok(Math.min(...sent) >= at.entity, `the ${tier} read started after wave 1 settled (sent at ${shown} ms, the entity answered at ${Math.round(at.entity - t0)} ms)`);
      assert.ok(Math.max(...sent) < at.entity + LATENCY.entity, `the ${tier} read started as wave 1 settled (sent at ${shown} ms)`);
    }
  }
  const ms = (t: number) => Math.round(t - t0);
  // The next tier's answer: a region waiting for its own tier completes before it.
  const order = Object.keys(LATENCY) as Tier[];
  const before = (tier: Tier) => (order.indexOf(tier) + 1 < order.length ? at[order[order.indexOf(tier) + 1]] : Infinity);

  const regionish = /Region$|Section$|^SectionBody$|^PledgeSummaryLine$|^Hole$/;
  console.info(
    `[reveal] /podcasts/${show.slug}, signed in; round trips ${JSON.stringify(LATENCY)} ms; answered ${JSON.stringify(Object.fromEntries(Object.entries(at).map(([k, v]) => [k, ms(v)])))}\n` +
      result.timings
        .filter((t) => regionish.test(t.component))
        .sort((a, b) => a.doneAt - b.doneAt)
        .map((t) => `  ${String(ms(t.doneAt)).padStart(5)} ms  ${t.path.slice(-3).join(" > ")}`)
        .join("\n"),
  );

  const failures: string[] = [];
  const within = (name: string, done: number, tier: Tier) => {
    if (done < at[tier] - 5) failures.push(`${name} completed at ${ms(done)} ms, before its ${tier} read answered (${ms(at[tier])} ms)`);
    if (done >= before(tier)) failures.push(`${name} completed at ${ms(done)} ms, after the next tier answered (${ms(before(tier))} ms): it waited for more than its ${tier} read`);
  };
  for (const name of ENTITY_REGIONS) {
    const times = doneAt(result.timings, name);
    if (times.length === 0) failures.push(`${name} did not render`);
    for (const done of times) within(name, done, "entity");
  }
  for (const done of doneAt(result.timings, "PledgeSummaryLine")) within("PledgeSummaryLine", done, "board");

  // Each section's body, in the layout's order (the list starts them in that order).
  const bodies = result.timings.filter((t) => t.component === "SectionBody").sort((a, b) => a.startedAt - b.startedAt);
  assert.equal(bodies.length, sectionOrder.length, `every listed section rendered its body (${sectionOrder.join(", ")})`);
  bodies.forEach((body, i) => within(`the ${sectionOrder[i]} section`, body.doneAt, SECTION_TIER[sectionOrder[i]]));

  assert.deepEqual(failures, [], "each region completes when its own reads answer");
});
