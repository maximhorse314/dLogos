// The show's layout read inside a statement (`services/podcasts/layout.ts`: whether a section shows,
// the hero's switches, the "You Might Also Like" picks) answers exactly as the page model decides in
// JavaScript (`buildPodcastPageModel`: `resolvePodcastSections`, `visible`, `heroTopicsCard`,
// `heroFansCard`; `SimilarPods`' cut), for stored configs of every shape the page renders: none, empty,
// entries shown, hidden and missing, an id stored twice (first wins), a malformed entry. A page bundle
// reads a section's part only where this says it shows. `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { podcasts } from "@/db/schema";
import { podcastHeroSwitch, podcastSectionShown, similarPodSlugs } from "@/services/podcasts";
import { PODCAST_SECTION_REGISTRY, type PodcastSectionCanonicalId } from "@/lib/podcast/sections";
import type { Podcast } from "@/interfaces/podcast";
import { installServerRender } from "./_render";

/** Every section a bundle part is gated on. Kairon is not (its activity feed is read for the welcome too), and the page
 *  model also hides it on an older hero setting (`kaironOn`) the statement does not read. */
const IDS = Array.from(new Set(Object.values(PODCAST_SECTION_REGISTRY).map((e) => e.id))).filter((id) => id !== "kairon") as PodcastSectionCanonicalId[];

const CONFIGS: Array<[string, unknown]> = [
  ["no config", null],
  ["empty", {}],
  ["all hidden", { sections: Object.values(PODCAST_SECTION_REGISTRY).map((e) => ({ id: e.configKey, visible: false })) }],
  ["all shown", { sections: Object.values(PODCAST_SECTION_REGISTRY).map((e) => ({ id: e.configKey, visible: true })) }],
  ["visible missing (shown), a default-hidden one turned on", { sections: [{ id: "guest_suggestions" }, { id: "top_fans", visible: true }, { id: "topics_questions", visible: "false" }] }],
  ["an id twice: the first wins", { sections: [{ id: "latest_episodes", visible: false }, { id: "latest_episodes", visible: true }, { id: "spin", visible: true }, { id: "spin", visible: false }] }],
  ["malformed entries", { sections: [{ id: 7, visible: false }, { visible: false }, { id: "swipe", visible: false }] }],
  ["hero switches", { hero: { show_topics_questions: true, show_top_fans: "true" }, sections: [{ id: "top_fans", visible: false }] }],
  ["hero switches off", { hero: { show_topics_questions: false, show_top_fans: true } }],
  ["similar picks", { similar_pods: [{ slug: "a" }, { name: "no slug" }, { slug: "" }, ...Array.from({ length: 12 }, (_, i) => ({ slug: `s${i}` }))] }],
];

test("a section shows, a hero switch is on, the similar picks: the statement's answer is the page model's, for every stored shape", async () => {
  // The page model's module graph (CSS and client modules) loads under the render hooks.
  installServerRender();
  const { buildPodcastPageModel } = require("@/app/(app)/podcasts/[slug]/_lib/pageModel") as typeof import("@/app/(app)/podcasts/[slug]/_lib/pageModel");
  const db = await getDemoDb();
  const [show] = await db.select({ id: podcasts.id, slug: podcasts.slug, name: podcasts.name }).from(podcasts).limit(1);
  for (const [label, config] of CONFIGS) {
    await db.update(podcasts).set({ pageConfig: config as never }).where(eq(podcasts.id, show.id));
    const model = buildPodcastPageModel({ podcast: { id: show.id, slug: show.slug, name: show.name, page_config: config } as unknown as Podcast, routeSlug: show.slug });
    const [row] = ((await db.execute(
      sql`select ${sql.join(
        IDS.map((id) => sql`${podcastSectionShown(show.id, id)} as ${sql.raw(`"${id}"`)}`),
        sql`, `,
      )}, ${podcastHeroSwitch(show.id, "show_topics_questions")} as "heroTopics", ${podcastHeroSwitch(show.id, "show_top_fans")} as "heroFans",
      (select coalesce(json_agg(x), '[]'::json) from (${similarPodSlugs(show.id)}) as picked(x)) as "similar"`,
    )) as unknown as { rows: Record<string, unknown>[] }).rows;
    for (const id of IDS) assert.equal(row[id], model.visible(id), `${label}: ${id}`);
    assert.equal(row.heroTopics, model.heroTopicsCard, `${label}: the hero's topics card`);
    // Featured Fans are read where the hero's card or the section shows them.
    assert.equal(row.heroFans || model.visible("community"), model.heroFansCard || model.visible("community"), `${label}: Featured Fans`);
    const picks = ((config as { similar_pods?: unknown } | null)?.similar_pods ?? []) as Array<{ slug?: unknown }>;
    const expected = Array.isArray(picks) ? picks.map((p) => p.slug).join(",").split(",").filter(Boolean).slice(0, 10) : [];
    assert.deepEqual(row.similar, expected, `${label}: the similar picks`);
  }
});
