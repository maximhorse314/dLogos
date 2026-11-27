// EACH REGION STREAMS AS SOON AS ITS OWN DATA IS READY, on the profile page. The route's real server
// render (`_render.ts`, as in `profileWaves.pglite.ts`) for an uncached first visit, signed in, over the
// live client against the demo database on the wire (`_wire.ts`), with each statement's round trip set
// apart so the moment a region completes tells which statement it waited for:
//
//   the entity statement (gate + hosted shows + nominated)    500 ms
//   the board (ranked shows, faces, totals, og facts)       1100 ms
//   the money (pledges, boosts, hidden pairs)                1400 ms
//   the content statement (every list below the hero)        1700 ms
//   the play statement (Spin and Swipe)                      2300 ms
//   the live statement (stats line, fan vote totals)         2900 ms
//   the viewer's own statement (star, voted shows)           4500 ms
//
// Two waves (docs/playbooks/services.md §4): the entity statement and the viewer's start at once (wave 1:
// `startProfileReads`, the viewer holes); the rest once the entity has settled (wave 2), each then taking
// its own round trip. So a region that completes at ~500 ms waited for the gate alone (wave 1), at ~1600
// ms for the board, at ~1900 for the money, and so on; the viewer's answers last (~4500). A region's
// completion is its server component's `doneAt` (`RenderOutcome.timings`). Both views: the most-voted
// speaker, and a fan. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb } from "@/db/client";
import { identityToken } from "@/utils/serverIdentity";
import { NODE_TYPE_THRESHOLD } from "@/constants";
import { serveOverTcp, type ServedPglite } from "./_wire";
import { asRoot, installServerRender, renderRequest, type ComponentTiming } from "./_render";

const LATENCY = { entity: 500, board: 1100, money: 1400, content: 1700, play: 2300, live: 2900, viewer: 4500 } as const;
type Tier = keyof typeof LATENCY;
const TIERS = Object.keys(LATENCY) as Tier[];

/** Which statement each region may wait for, at most (it completes before the next tier answers). */
const SPEAKER_EXPECT: Array<[component: string, tier: Tier]> = [
  ["HeroRegion", "entity"],
  ["NavRegion", "entity"],
  ["SkeletonFitEntityRegion", "entity"],
  ["HeroPodium", "board"],
  ["HeadRegion", "board"],
  // The board section shows each row's money; the podium (the ranking alone) does not wait for it.
  ["BoardSection", "money"],
  ["PledgeLine?", "money"],
  ["ActivitySection", "content"],
  ["FansSection", "content"],
  ["MediaSection?", "content"],
  ["KaironSection", "content"],
  // The content half of the skeleton fit (no box) also says whether the Swipe deck is empty: the play statement.
  ["SkeletonFitContentRegion", "play"],
  ["SpinSection", "play"],
  ["SwipeSection", "play"],
  ["HeroStatsLine", "live"],
];
const FAN_EXPECT: Array<[component: string, tier: Tier]> = [
  ["HeroRegion", "entity"],
  ["NavRegion", "entity"],
  ["SkeletonFitEntityRegion", "entity"],
  ["FanBody", "content"],
  ["SkeletonFitContentRegion", "content"],
  ["LiveFanStats", "live"],
];
/** The section list renders its sections' boundaries without awaiting any read: it completes with the gate. */
const LIST = "SpeakerSectionList";

type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };
type Row = Record<string, any>;
type Subject = { name: string; slug: string; expect: Array<[string, Tier]> };

let served: ServedPglite;
const tierOf = new Map<string, Tier>();
const entitySql = new Set<string>();
let route: { root: Module; app: Module; page: Module };
let viewer: { id: string; email: string; cookie: string };
const subjects: Subject[] = [];

before(async () => {
  const demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, {
    latencyMs: LATENCY.entity,
    latencyFor: (text) => {
      const tier = tierOf.get(text);
      return tier ? LATENCY[tier] : undefined;
    },
  });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "profile-reveal-test";
  // A pool too large to queue anything: a read waits for the code's own awaits, never for a free connection.
  ((await getDb()) as unknown as { $client: { options: { max: number } } }).$client.options.max = 100;

  const rows = async (q: ReturnType<typeof sql>) => ((await demo.execute(q)) as unknown as { rows: Row[] }).rows;
  const [speaker] = await rows(sql`
    select n.slug, s.signer_id, s.email from nomination_signatures s join profiles n on n.id = s.nominee_profile_id
    where n.slug is not null and s.signer_id is not null and s.email is not null
      and n.id = (select nominee_profile_id from nomination_signatures group by 1 order by count(*) desc limit 1)
    order by s.created_at limit 1`);
  const [fan] = await rows(sql`
    select slug from profiles where slug is not null and slug <> ${speaker.slug}
      and coalesce(node_type, case when coalesce(x_follower_count, 0) >= ${NODE_TYPE_THRESHOLD} then 'kol' else 'fan' end) = 'fan'
      and coalesce(page_config ->> 'view_override', 'fan') = 'fan'
    order by slug limit 1`);
  viewer = { id: speaker.signer_id, email: speaker.email, cookie: `dlogos_user=${encodeURIComponent(identityToken({ id: speaker.signer_id, email: speaker.email, x_handle: null }))}` };
  subjects.push({ name: "speaker", slug: speaker.slug, expect: SPEAKER_EXPECT }, { name: "fan", slug: fan.slug, expect: FAN_EXPECT });

  installServerRender();
  route = { root: require("@/app/layout"), app: require("@/app/(app)/layout"), page: require("@/app/(app)/profiles/[slug]/page") };
  // Each statement's SQL, from its loader run alone (outside a render, `cache()` runs it afresh). The
  // play statement twice: it reads the pool lookup only while this instance's copy is stale.
  const loaders = require("@/app/(app)/profiles/[slug]/_lib/loaders");
  const page = require("@/app/(app)/profiles/[slug]/_lib/loaders/page");
  const log = console.log;
  console.log = () => undefined;
  try {
    for (const { slug } of subjects) {
      const reads: Array<[Tier, () => Promise<unknown>]> = [
        ["entity", () => loaders.loadProfileEntity(slug)],
        ["board", () => page.loadSpeakerRanking(slug, 12)],
        ["money", () => page.loadSpeakerMoney(slug)],
        ["content", () => page.loadProfileContent(slug, null)],
        ["play", () => page.loadProfilePlay(slug, null)],
        ["play", () => page.loadProfilePlay(slug, null)],
        ["live", () => page.loadProfileLive(slug)],
        ["viewer", () => page.loadProfileViewer(slug, viewer.id, viewer.email)],
      ];
      for (const [tier, read] of reads) {
        const { statements } = await served.record(read);
        assert.ok(statements.length > 0, `the ${tier} read sends a statement`);
        for (const s of statements) if (tier !== "entity") tierOf.set(s.sql, tier);
        else entitySql.add(s.sql);
      }
    }
  } finally {
    console.log = log;
  }
  for (const subject of subjects) await visit(subject);
});

after(async () => {
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

/** One uncached first visit, signed in, as Next renders it for a browser. */
async function visit(subject: Subject) {
  const props = { params: Promise.resolve({ slug: subject.slug }), searchParams: Promise.resolve({}) };
  const tree = createElement(route.root.default, { params: props.params }, createElement(route.app.default, { params: props.params }, createElement(route.page.default, props)));
  const log = console.log;
  console.log = () => undefined;
  try {
    return await served.record(() =>
      renderRequest({ cookie: viewer.cookie }, () => [asRoot("generateMetadata", () => route.page.generateMetadata?.(props)), asRoot("page", () => tree)]),
    );
  } finally {
    console.log = log;
  }
}

const doneAt = (timings: ComponentTiming[], component: string) => timings.filter((t) => t.component === component).map((t) => t.doneAt);

for (const index of [0, 1]) {
  test(`the ${index === 0 ? "speaker" : "fan"} view, an uncached first visit: each region completes when its own statement answers`, async () => {
    const subject = subjects[index];
    const { result, statements, lateMs } = await visit(subject);
    assert.deepEqual(
      result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
      [],
      "no region failed",
    );
    assert.deepEqual(result.signals, [], "the profile renders");
    assert.ok(lateMs < (LATENCY.board - LATENCY.entity) / 2, `every answer near its round trip (late by ${lateMs.toFixed(0)} ms)`);

    const tierOfStatement = (text: string): Tier => tierOf.get(text) ?? "entity";
    const t0 = Math.min(...statements.map((s) => s.sentAt));
    const answered = Object.fromEntries(
      TIERS.map((tier) => [tier, Math.min(...statements.filter((s) => tierOfStatement(s.sql) === tier).map((s) => s.doneAt))]),
    ) as Record<Tier, number>;
    const ms = (t: number) => Math.round(t - t0);
    const regionish = /Region$|Section$|^Live|^Hero|^Fan|List$|^PledgeLine$/;
    console.info(
      `[reveal] /profiles/${subject.slug}, signed in; round trips ${JSON.stringify(LATENCY)} ms; answered: ` +
        TIERS.map((t) => `${t} ${Number.isFinite(answered[t]) ? ms(answered[t]) : "-"}`).join(", ") +
        "\nregions (complete at):\n" +
        result.timings
          .filter((t) => regionish.test(t.component))
          .sort((a, b) => a.doneAt - b.doneAt)
          .map((t) => `  ${String(ms(t.doneAt)).padStart(5)} ms  ${t.path.slice(-3).join(" > ")}`)
          .join("\n"),
    );

    // Wave 1 (the entity, the viewer's) went out before any answer came back; every other statement of the
    // page once the entity answered, and right then. (The board rows' Shape / Rally read follows the
    // viewer's voted shows: wave 2 too, not timed here.)
    const firstAnswer = Math.min(...statements.map((s) => s.doneAt));
    for (const s of statements.filter((st) => tierOf.has(st.sql) || entitySql.has(st.sql))) {
      const tier = tierOfStatement(s.sql);
      if (tier === "entity" || tier === "viewer") assert.ok(s.sentAt < firstAnswer, `the ${tier} statement sent in wave 1, before any answer came back`);
      else {
        assert.ok(s.sentAt >= answered.entity, `the ${tier} statement sent after wave 1 settled (at ${ms(s.sentAt)} ms, the entity answered at ${ms(answered.entity)} ms)`);
        assert.ok(s.sentAt < answered.entity + LATENCY.entity, `the ${tier} statement sent as wave 1 settled (at ${ms(s.sentAt)} ms)`);
      }
    }

    const failures: string[] = [];
    for (const [expected, tier] of subject.expect) {
      // `?`: a section the profile may have nothing for (it renders nothing then).
      const component = expected.replace(/\?$/, "");
      const times = doneAt(result.timings, component);
      if (times.length === 0 && !expected.endsWith("?")) failures.push(`${component} did not render`);
      const next = TIERS[TIERS.indexOf(tier) + 1];
      const limit = next ? answered[next] : Infinity;
      for (const done of times) {
        if (done >= limit) failures.push(`${component} completed at ${ms(done)} ms, after the ${next} statement answered (${ms(limit)} ms): it waited for more than the ${tier} statement`);
        if (Number.isFinite(answered[tier]) && done < answered[tier] && tier !== "entity") {
          // Rendering before its own read answered would mean it did not render that read.
          failures.push(`${component} completed at ${ms(done)} ms, before its ${tier} statement answered (${ms(answered[tier])} ms)`);
        }
      }
    }
    if (index === 0) {
      for (const done of doneAt(result.timings, LIST)) if (done >= answered.board) failures.push(`${LIST} completed at ${ms(done)} ms: it waited for a section's read`);
    }
    assert.deepEqual(failures, [], "each region completes when its own statement answers");
  });
}
