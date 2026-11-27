// EACH REGION STREAMS AS SOON AS ITS OWN DATA IS READY, on the episode page. The route's real server
// render (`_render.ts`, as in `episodeWaves.pglite.ts`) for an uncached first visit, signed in, over the
// live client against the demo database on the wire (`_wire.ts`), with each statement's round trip set
// apart so the moment a region completes tells which reads it waited for:
//
//   the gate (show + episode)                      500 ms   wave 1
//   the viewer's statement                         3300 ms  wave 1 (beside the gate)
//   the content statement                          1100 ms  wave 2 (after the gate)
//   the onward statement                           1700 ms  wave 2
//   the live counts                                3900 ms  wave 2
//
// Two waves (`firstWave.ts`, docs/playbooks/services.md §4): the gate and the viewer's start at once; the
// rest once the gate has settled. So the nav, the hero, the section column and the rail complete at
// ~500 ms, on wave 1 alone (the gate); the head, the hero's campaign line, the rail's share card and the
// sections down to the discussion at ~1600 (content); the follow-ups and more episodes at ~2200
// (onward); the viewer holes at ~3300, never waiting for the live counts (~4400); the cached regions
// never wait for the live or the viewer's reads. A region's completion is its server component's `doneAt`
// (`RenderOutcome.timings`): its output walked to the end, the `<Suspense>` boundaries below it left
// out, i.e. when Fizz could reveal it. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb } from "@/db/client";
import { serveOverTcp, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderRequest, type ComponentTiming } from "./_render";
import { seedEpisodeEngagement, type EpisodeSeed } from "./_episodeSeed";

const LATENCY = { gate: 500, content: 1100, onward: 1700, viewer: 3300, live: 3900 } as const;
type Tier = Exclude<keyof typeof LATENCY, "gate">;

/** Render from the gate alone: the frame's regions (their other parts are nested boundaries). */
const GATE_REGIONS = ["NavRegion", "HeroRegion", "SectionsRegion", "RailRegion", "SkeletonFitEntityRegion", "VisitorActionHost"] as const;
/** Render from the content statement. */
const CONTENT_PARTS = [
  "HeadRegion",
  "CampaignLine",
  "ShareEpisodeCard",
  "TakeawaysSection",
  "FactCheckSection",
  "ChaptersSection",
  "AskSection",
  "ReviewsSection",
  "DiscussionSection",
] as const;
/** Render from the onward statement. */
const ONWARD_PARTS = ["FollowUpsSection", "MoreEpisodesSection"] as const;
/** The viewer holes (each slot's `Hole`; its renderer is called inside it): they await the viewer's statement, never the live counts. */
const VIEWER_PARTS = ["Hole"] as const;
/** The live holes. */
const LIVE_PARTS = ["StatsStrip", "RatingChip"] as const;

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };

let served: ServedPglite;
const tierOf = new Map<string, Tier>();
const gateSql = new Set<string>();
let route: { root: Module; app: Module; page: Module };
let seed: EpisodeSeed;

before(async () => {
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "episode-reveal-test";
  const demo = await getDemoDb();
  seed = await seedEpisodeEngagement(demo);
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, {
    latencyMs: LATENCY.gate,
    latencyFor: (text) => {
      const tier = tierOf.get(text);
      return tier ? LATENCY[tier] : undefined;
    },
  });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  ((await getDb()) as unknown as { $client: { options: { max: number } } }).$client.options.max = 100;

  installServerRender();
  route = {
    root: require("@/app/layout"),
    app: require("@/app/(app)/layout"),
    page: require("@/app/(app)/podcasts/[slug]/episodes/[episodeSlug]/page"),
  };
  // Each statement's SQL, from its loader run alone (outside a render, `cache()` runs it afresh).
  const loaders = require("@/app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/loaders");
  const { podcastSlug: p, episodeSlug: e } = seed;
  const reads: Array<[Tier | "gate", () => Promise<unknown>]> = [
    ["gate", () => loaders.loadEpisodeGate(p, e)],
    ["content", () => loaders.loadEpisodeContent(p, e)],
    ["onward", () => loaders.loadEpisodeOnward(p, e)],
    ["viewer", () => loaders.loadEpisodeViewer(p, e, seed.viewer.profileId)],
    ["live", () => loaders.loadEpisodeLive(p, e)],
  ];
  const log = console.log;
  console.log = () => undefined;
  try {
    for (const [tier, read] of reads) {
      const { statements } = await served.record(read);
      assert.ok(statements.length > 0, `the ${tier} read sends a statement`);
      for (const s of statements) {
        if (tier === "gate") gateSql.add(s.sql);
        else tierOf.set(s.sql, tier);
      }
    }
  } finally {
    console.log = log;
  }
  // One unmeasured visit: the lazily required modules compile here.
  await visit();
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

/** One uncached first visit, signed in, as Next renders it for a browser. */
async function visit() {
  const props = { params: Promise.resolve({ slug: seed.podcastSlug, episodeSlug: seed.episodeSlug }), searchParams: Promise.resolve({}) };
  const tree = createElement(route.root.default, { params: props.params }, createElement(route.app.default, { params: props.params }, createElement(route.page.default, props)));
  const log = console.log;
  console.log = () => undefined;
  try {
    return await served.record(() =>
      renderRequest({ cookie: seed.viewer.cookie }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)]),
    );
  } finally {
    console.log = log;
  }
}

/** Every completion of `component`. */
const doneAt = (timings: ComponentTiming[], component: string) => timings.filter((t) => t.component === component).map((t) => t.doneAt);

test("an uncached first visit: each region completes when its own statement answers (the gate: nav, hero, column, rail; never the live or viewer reads)", async () => {
  const { result, statements, lateMs } = await visit();
  assert.deepEqual(
    result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
    [],
    "no region failed",
  );
  assert.deepEqual(result.signals, [], "the episode renders (no notFound / redirect)");
  assert.ok(lateMs < (LATENCY.content - LATENCY.gate) / 2, `every answer near its round trip (late by ${lateMs.toFixed(0)} ms)`);

  const tierOfStatement = (text: string) => tierOf.get(text) ?? (gateSql.has(text) ? "gate" : "layout");
  const answered = (tier: string) => Math.min(...statements.filter((s) => tierOfStatement(s.sql) === tier).map((s) => s.doneAt));
  const t0 = Math.min(...statements.map((s) => s.sentAt));
  const at = { gate: answered("gate"), content: answered("content"), onward: answered("onward"), viewer: answered("viewer"), live: answered("live") };
  for (const [tier, ms] of Object.entries(at)) assert.ok(Number.isFinite(ms), `the render sent the ${tier} read`);
  const ms = (t: number) => Math.round(t - t0);
  // The click host's viewer slot starts the viewer's statement beside the gate, not after it (one wave signed in).
  const viewerSent = Math.min(...statements.filter((s) => tierOfStatement(s.sql) === "viewer").map((s) => s.sentAt));
  assert.ok(viewerSent < at.gate, `the viewer's statement starts beside the gate (sent at ${ms(viewerSent)} ms, the gate answered at ${ms(at.gate)} ms)`);
  // Wave 2: once the gate has answered (never beside it), and right then (never after another read).
  for (const tier of ["content", "onward", "live"] as const) {
    const sent = statements.filter((s) => tierOfStatement(s.sql) === tier).map((s) => s.sentAt);
    assert.ok(Math.min(...sent) >= at.gate, `the ${tier} read starts after wave 1 settled (sent at ${sent.map(ms).join(", ")} ms, the gate answered at ${ms(at.gate)} ms)`);
    assert.ok(Math.max(...sent) < at.gate + LATENCY.gate, `the ${tier} read starts as wave 1 settles (sent at ${sent.map(ms).join(", ")} ms)`);
  }

  const reads = statements.map((s) => `  ${`${ms(s.sentAt)}-${ms(s.doneAt)}`.padStart(11)} ms  ${tierOfStatement(s.sql).padEnd(8)} ${s.sql.replace(/\s+/g, " ").trim().slice(0, 70)}`);
  const named = new Set<string>([...GATE_REGIONS, ...CONTENT_PARTS, ...ONWARD_PARTS, ...VIEWER_PARTS, ...LIVE_PARTS, "SkeletonFitContentRegion", "SideEffectsRegion"]);
  const regions = result.timings
    .filter((t) => named.has(t.component))
    .sort((a, b) => a.doneAt - b.doneAt)
    .map((t) => `  ${String(ms(t.doneAt)).padStart(5)} ms  ${t.path.slice(-3).join(" > ")}`);
  console.info(
    `[reveal] /podcasts/${seed.podcastSlug}/episodes/${seed.episodeSlug}, signed in; round trips ${JSON.stringify(LATENCY)} ms; ` +
      `answered: ${Object.entries(at)
        .map(([tier, t]) => `${tier} ${ms(t)}`)
        .join(", ")} ms (from the first read sent)\nreads (sent-done):\n${reads.join("\n")}\nregions (complete at):\n${regions.join("\n")}`,
  );

  const failures: string[] = [];
  const within = (names: readonly string[], from: number, before: number, why: string) => {
    for (const name of names) {
      const times = doneAt(result.timings, name);
      if (times.length === 0) failures.push(`${name} did not render`);
      for (const done of times) {
        if (done < from || done >= before) failures.push(`${name} completed at ${ms(done)} ms, not between ${ms(from)} and ${ms(before)} (${why})`);
      }
    }
  };
  within(GATE_REGIONS, at.gate, at.content, "renders from the gate alone: wave 1");
  within(CONTENT_PARTS, at.content, at.onward, "renders from the content statement");
  within(ONWARD_PARTS, at.onward, at.viewer, "renders from the onward statement");
  within(["SkeletonFitContentRegion"], at.onward, at.viewer, "sizes from the content and onward statements, never the live or viewer reads");
  // Ask's hole needs only the session (and the content's suggestions), so it lands with the content.
  within(VIEWER_PARTS, at.gate, at.live, "a viewer hole never awaits the live counts");
  within(LIVE_PARTS, at.live, Infinity, "a live hole");
  assert.deepEqual(failures, [], "each region completes when its own statement answers");
});
