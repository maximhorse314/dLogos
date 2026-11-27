import { resolvePodcastSections, PODCAST_SECTION_REGISTRY } from "@/lib/podcast/sections";
import type { SectionId } from "@/interfaces/podcast";
import type { Podcast } from "@/interfaces/podcast";
import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import { fitMatches } from "@/app/_shared/lib/__tests__/fitInPlace";
import {
  EPISODES_DEFAULT,
  boardHeights,
  contentFitVars,
  entityFitVars,
  episodesFit,
  PODCAST_FIT_IDS,
  PODCAST_FIT_ROOT,
  spotlightHeights,
  type FitSectionId,
  type SpotlightEpisodeFit,
} from "../skeletonFit";
import type { PodcastPageModel } from "../pageModel";

/** The list skeleton's default places (`LIST_SKELETON_IDS`): every rendered section, then similar. */
const LIST: FitSectionId[] = [
  ...resolvePodcastSections(undefined, { alsoRender: Object.keys(PODCAST_SECTION_REGISTRY) as SectionId[] }).map((s) => s.entry.id),
  "similar",
];

function model(podcast: Partial<Podcast>, { statsLine = true }: { statsLine?: boolean } = {}): PodcastPageModel {
  const sections = resolvePodcastSections(podcast.page_config?.sections, { alsoRender: ["spotlight"] });
  const byId = new Map(sections.map((s) => [s.entry.id, s]));
  return {
    podcast: { id: "p", name: "Show", slug: "show", description: "", social_links: [], hosts: [], ...podcast } as Podcast,
    sections,
    visible: (id) => byId.has(id) && !byId.get(id)?.hiddenByLayout,
    subtitleFor: (id) => byId.get(id)?.subtitle,
    heroStatsLine: statsLine,
  } as PodcastPageModel;
}

describe("entityFitVars", () => {
  it("hides what the default layout does not render and closes the gaps in order", () => {
    const vars = entityFitVars(model({ host: "Ada" }), LIST);
    expect(vars["--sk-d-shape"]).toBe("none");
    expect(vars["--sk-d-voices"]).toBe("none");
    expect(vars["--sk-d-community"]).toBe("none");
    expect(vars["--sk-d-similar"]).toBe("none");
    expect(vars["--sk-d-nominations"]).toBeUndefined();
    // The shown ones keep their relative order.
    const shown = LIST.filter((id) => !vars[`--sk-d-${id}`]);
    const order = shown.map((id) => Number(vars[`--sk-o-${id}`] ?? LIST.indexOf(id)));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("follows a stored layout that moves a section", () => {
    const sections = [
      { id: "guest_suggestions", visible: true, order: 1 },
      { id: "topics_questions", visible: true, order: 2 },
      { id: "swipe", visible: true, order: 3 },
    ];
    const vars = entityFitVars(model({ host: "Ada", page_config: { sections } as Podcast["page_config"] }), LIST);
    expect(Number(vars["--sk-o-shape"])).toBeLessThan(Number(vars["--sk-o-swipe"] ?? LIST.indexOf("swipe")));
  });

  it("sizes the hero's variable lines", () => {
    const links = Array.from({ length: 5 }, (_, i) => ({ name: `l${i}`, url: `https://example.com/${i}` }));
    const vars = entityFitVars(model({ social_links: links, description: "lorem ipsum dolor sit amet ".repeat(6) }, { statsLine: false }), LIST);
    expect(vars["--sk-soc"]).toBe(2);
    expect(vars["--sk-d-hosts"]).toBe("none");
    expect(vars["--sk-more-m"]).toBe("block");
    expect(vars["--sk-more-d"]).toBeUndefined();
    expect(vars["--sk-d-stats"]).toBe("none");
    expect(vars["--sk-nom-sub"]).toBeUndefined();
    expect(entityFitVars(model({ name: "The Joe Rogan Experience" }), LIST)["--sk-nom-sub"]).toBe(2);
  });

  it("counts the description's lines (at most two) and the chips' rows", () => {
    const short = entityFitVars(model({ description: "A short one." }), LIST);
    expect(short["--sk-dl-m"]).toBe(1);
    expect(short["--sk-dl-d"]).toBe(1);
    expect(short["--sk-d-chips"]).toBe("none");
    const long = entityFitVars(model({ description: "lorem ipsum dolor sit amet ".repeat(20), categories: ["technology"], tags: ["a", "b"] }), LIST);
    expect(long["--sk-dl-m"]).toBeUndefined();
    expect(long["--sk-dl-d"]).toBeUndefined();
    expect(long["--sk-d-chips"]).toBeUndefined();
    expect(long["--sk-ch-m"]).toBeUndefined();
  });
});

const episode = (over: Partial<SpotlightEpisodeFit> = {}): SpotlightEpisodeFit => ({
  title: "Short",
  stats: ["0"],
  campaign: null,
  chips: [],
  audio: false,
  glance: { chapters: [], summary: null, takeaway: null, claims: false },
  ...over,
});

describe("the content heights (measured on the demo shows at 390 and 1440 px, 2026-10-21)", () => {
  it("the board: rows, money badges, the Frontrunners, Show more, the header", () => {
    // JRE's first page: two guests, one with a badge; a two-line phone subtitle.
    expect(boardHeights({ subtitle: "Who fans want to see on The Joe Rogan Experience", badges: [0, 1], top3: false, more: false })).toEqual({
      m: 331.25,
      d: 279,
    });
    const full = boardHeights({ subtitle: "Who fans want to see", badges: Array(12).fill(0), top3: true, more: true });
    expect(full.d).toBe(316 + 50 + 54 + 40 + 2 + 41 + 12 * 64 + 11 + 7);
  });

  it("Latest Episodes without a fit is the full first page the skeleton was sized for", () => {
    expect(EPISODES_DEFAULT).toEqual({ rows: { m: 6, s: 3, d: 2 }, extra: { m: 70, d: 88 } });
    expect(episodesFit({ subtitle: null, shown: 1, more: false })).toEqual({ rows: { m: 1, s: 1, d: 1 }, extra: { m: -40, d: -22 } });
  });

  it("the Featured Episode: the artwork column, the title column, the glance", () => {
    expect(spotlightHeights("The show's latest episode", [episode()])).toEqual({ m: 232 + 24 + 172 - 12, d: 232 + 7 });
    const rich = episode({
      audio: true,
      glance: { chapters: [{ title: "Intro", time: "0:00" }], summary: "One line.", takeaway: null, claims: true },
    });
    const h = spotlightHeights("The show's latest episode", [rich]);
    // The cards (summary 81.5, claims 78) set the desktop row; on a phone the chapter column comes first.
    expect(h.d).toBe(232 + 32 + 192 + 7);
    expect(h.m).toBe(232 + 24 + (30 + 32 + 16 + 78.5 + 48) + 32 + (24.5 + 34 + 40) + 24 + 81.5 + 12 + 78 - 12);
  });
});

describe("fitStyleBytes", () => {
  it("stays under React's 500 B outlining threshold for the busiest show", () => {
    const sections = LIST.filter((id) => id !== "similar")
      .reverse()
      .map((id, i) => ({ id: Object.values(PODCAST_SECTION_REGISTRY).find((e) => e.id === id)!.configKey, visible: true, order: i + 1 }));
    const entity = entityFitVars(model({ page_config: { sections, similar_pods: [{ slug: "a" }] } as Podcast["page_config"] }, { statsLine: false }), LIST);
    const content = contentFitVars({
      empty: LIST.slice(0, -3),
      pledgeLine: false,
      board: { subtitle: "x ".repeat(100), badges: Array(12).fill(2), top3: true, more: true },
      episodes: { subtitle: "x ".repeat(100), shown: 1, more: false },
      spotlight: { subtitle: "x ".repeat(100), episodes: [episode({ title: "x ".repeat(100) }), episode()] },
    });
    expect(fitStyleBytes(PODCAST_FIT_ROOT, PODCAST_FIT_IDS.entity, entity)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
    expect(fitStyleBytes(PODCAST_FIT_ROOT, PODCAST_FIT_IDS.content, content)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
  });
});

describe("PODCAST_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  it.each(Object.values(PODCAST_FIT_IDS))("hole %s: never while its <style> waits in React's hidden block, and once revealed", (id) => {
    expect(fitMatches(PODCAST_FIT_ROOT, id, "inside")).toEqual({ waiting: false, inPlace: true });
  });
});
