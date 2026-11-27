import { resolveNominationSections, type NominationPageSection, type NominationSectionId } from "@/lib/nomination/sections";
import type { NominationCatalyst } from "@/hooks/useNominationCatalysts";
import { chunkFitVars, fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import { fitMatches } from "@/app/_shared/lib/__tests__/fitInPlace";
import {
  BODY_DEFAULTS,
  catalystsBody,
  contentFitVars,
  contextBody,
  deepDiveBody,
  entityFitVars,
  hubHeight,
  NOMINATION_FIT_IDS,
  NOMINATION_FIT_ROOT,
  relatedBody,
  shapeBody,
  supportersBody,
  voicesBody,
  voteRowsHeight,
  wrappedLines,
  type NominationFitContent,
} from "../skeletonFit";
import type { NominationPageModel } from "../pageModel";

const text = (length: number) => "x".repeat(length);
/** Prose of `count` words: it wraps at spaces, as a catalyst's "why" does. */
const words = (count: number) => Array.from({ length: count }, () => "word").join(" ");

/** The list skeleton's slots on a deployment that shows pledging. */
const LIST = resolveNominationSections(undefined)
  .map((s) => s.id)
  .filter((id) => !["stats", "activity_chiron", "topics_carousel", "hero_speaker_overlay", "saying"].includes(id)) as NominationSectionId[];

function model(over: { sections?: NominationPageSection[]; title?: string; sponsors?: number; slides?: number; chips?: string[]; createdOn?: string | null } = {}) {
  const sections = resolveNominationSections(over.sections);
  const byId = new Map(sections.map((s) => [s.id, s]));
  return {
    sections,
    visible: (id: NominationSectionId) => byId.get(id)?.visible ?? false,
    nomineeName: "Michael Saylor",
    core: {
      podcast: { name: "The Joe Rogan Experience" },
      metadataRow: over.title ? { custom_title: over.title } : null,
      sponsors: Array.from({ length: over.sponsors ?? 1 }, (_, i) => ({ id: String(i) })),
      shareTemplates: Array.from({ length: over.slides ?? 3 }, (_, i) => ({ slot: i + 1, hero_order: i, image_url: `https://x/${i}.png` })),
      signatureCount: 120,
      pledgeStats: { total_amount_cents: 44500, unique_backers: 9 },
    },
    taxonomy: (over.chips ?? ["Bitcoin & Crypto", "Economics", "Tech", "Entrepreneurship"]).map((label) => ({ key: label, label })),
    createdOn: over.createdOn === undefined ? "July 1, 2026" : over.createdOn,
    boostReady: false,
    pledgeReady: true,
  } as unknown as NominationPageModel;
}

const catalyst = (over: Partial<NominationCatalyst> = {}): NominationCatalyst =>
  ({
    id: "c",
    name: "A catalyst",
    descriptor: "Investor",
    // A "why" that takes the card's three clamped lines at every width.
    comment: words(30),
    social_links: [{ platform: "x", url: "https://x.com/someone" }],
    supported: false,
    support_proof_url: null,
    rally_count: 0,
    ...over,
  }) as NominationCatalyst;

/** The demo's rich nomination (JRE × John Carmack), as `check:skeletons` measured it. */
const CARMACK_SHAPE = {
  title: "Shape What Gets Discussed",
  subtitle: "Suggest topics and questions you want covered",
  rows: [
    { title: "AGI timelines: why Carmack thinks the first breakthroughs will come from small teams" },
    { title: "Would you ever open-source the Keen Technologies research the way you did the id engines?" },
    { title: "The lost art of engine programming - what modern game devs gave up" },
    { title: "A fourth row" },
  ],
  emptyHint: "Be the first to suggest a topic or ask a question for this dialogue",
};
const CARMACK_CONTEXT = {
  title: "The Case for This Conversation",
  subtitle: null,
  hook: "The programmer who built Doom, flew rockets on weekends, and now bets he can crack AGI with a six-person team.",
  body: "A long why.",
  clipped: { m: true, d: true },
  empty: false,
};

/** A section's measured height (page px) → its skeleton's body box at that width. */
const box = (total: number, w: "m" | "d" | "i") => total - (w === "m" ? 41 : 65) - 86;
const within4 = (value: number, expected: number) => expect(Math.abs(value - expected)).toBeLessThanOrEqual(4);

const RICH: NominationFitContent = {
  empty: [],
  deepDive: true,
  catalysts: [catalyst({ supported: true, support_proof_url: "https://x.com/p" }), ...Array.from({ length: 7 }, () => catalyst())],
  catalystsTotal: 8,
  shape: CARMACK_SHAPE,
  supporters: { title: "Supporters", subtitle: "12 people catalyzing dialogue", comments: [text(90), null, null, text(95), null, text(100)], hasMore: true },
  relatedLists: ["More voices on The Joe Rogan Experience", "Where else should Michael Saylor appear?"],
  context: CARMACK_CONTEXT,
  voices: null,
  deepDiveLinks: ["Armadillo Aerospace - background reading on the least-known chapter."],
  voteRows: 12,
  statsSub: false,
  pledgesLatest: 9,
  pledgesPhone: 0,
  discuss: false,
  championed: true,
};

describe("the nomination's skeleton fit", () => {
  it("reproduces the reference nomination's catalysts and related bodies (the skeleton's defaults)", () => {
    for (const w of ["m", "d"] as const) {
      expect(Math.round(catalystsBody(RICH.catalysts, RICH.catalystsTotal, w))).toBe(BODY_DEFAULTS.catalysts[w]);
      expect(Math.round(relatedBody(RICH.relatedLists, w))).toBe(BODY_DEFAULTS.related[w]);
    }
  });

  it("sizes the text-sized sections as the demo's rich nomination measures them", () => {
    // Shape: titles wrapped at the row's width beside the type icon (490 / 711 px; 505 px signed in).
    within4(shapeBody(CARMACK_SHAPE, "d"), box(490, "d"));
    within4(shapeBody(CARMACK_SHAPE, "m"), box(711, "m"));
    within4(shapeBody(CARMACK_SHAPE, "i"), box(505, "i"));
    // Context: the cards, the hook, the clipped "why" (626 / 788 px).
    within4(contextBody(CARMACK_CONTEXT, "d"), box(626, "d"));
    within4(contextBody(CARMACK_CONTEXT, "m"), box(788, "m"));
    // Deep dive: one link, wrapping on a phone (193 px at both widths).
    within4(deepDiveBody(RICH.deepDiveLinks, "d"), box(193, "d"));
    within4(deepDiveBody(RICH.deepDiveLinks, "m"), box(193, "m"));
    // Voices: two YouTube cards and a link card, unclipped at 1440, clipped on a phone (701 / 908 px).
    const voices = {
      title: "What People Are Saying",
      subtitle: "Voices already speaking out in support of this conversation.",
      cards: [
        { kind: "youtube" as const, comment: "John Carmack on Doom, Quake, VR and AGI - the five-hour conversation that shows exactly why he belongs on JRE." },
        { kind: "youtube" as const, comment: "Keen Technologies: the AGI bet, explained by Carmack himself." },
        { kind: "link" as const, description: "Armadillo Aerospace - background reading on the least-known chapter." },
      ],
      hasMore: false,
      emptyMessage: "No voices yet. Submit a tweet, video, or post to be the first.",
    };
    within4(voicesBody(voices, "d"), box(701, "d"));
    within4(voicesBody(voices, "m"), box(908, "m"));
    // The sparse nomination's empty voices box (386 / 446 px).
    within4(voicesBody({ ...voices, cards: [] }, "d"), box(386, "d"));
    within4(voicesBody({ ...voices, cards: [] }, "m"), box(446, "m"));
    // Supporters: one row with a one-line comment (the sparse nomination, 298 px at 1440).
    within4(supportersBody({ title: "Supporters", subtitle: "1 people catalyzing dialogue", comments: ["Short and sweet."], hasMore: false }, "d"), box(298, "d"));
    // The vote card's list: three rows (253 px) or one (145 px).
    expect(voteRowsHeight(12)).toBe(253);
    expect(voteRowsHeight(1)).toBe(145);
    // The Hub's title on one line on a phone ("Help get Jensen Huang on Acquired", 737 px).
    within4(hubHeight(6, true, "m", "Help get Jensen Huang on Acquired"), 737);
  });

  it("follows the layout: a stored order, hidden sections, a sponsor with nothing to show", () => {
    const sections = resolveNominationSections(undefined).map((s) => (s.id === "share" ? { ...s, visible: true, order: 15.5 } : s));
    sections.sort((a, b) => a.order - b.order);
    const vars = entityFitVars(model({ sections, sponsors: 0 }), LIST);
    expect(Number(vars["--sk-o-share"])).toBeLessThan(Number(vars["--sk-o-related"]));
    expect(vars["--sk-d-sponsor"]).toBe("none");
    expect(vars["--sk-d-hsp"]).toBe("none");
    expect(vars["--sk-d-deep_dive"]).toBe("none");
  });

  it("fits the hero: title lines, chips, the pairing without share cards, the date line", () => {
    const saylor = entityFitVars(model({ title: "Is Bitcoin Dying? Get Michael Saylor on The Joe Rogan Experience" }), LIST);
    expect(saylor["--sk-tt-m"]).toBeUndefined();
    expect(saylor["--sk-tt-d"]).toBeUndefined();
    const bryan = entityFitVars(model({ title: "Get Bryan Johnson on Modern Wisdom", slides: 0, chips: [], createdOn: null }), LIST);
    expect(bryan).toMatchObject({ "--sk-tt-m": 2, "--sk-tt-d": 1, "--sk-d-car": "none", "--sk-d-pair": "block", "--sk-d-chips": "none", "--sk-d-made": "none" });
    expect(wrappedLines("Where else should Bryan Johnson appear?", 33)).toBe(2);
  });

  it("stays under React's 500 B outlining threshold for the busiest nomination", () => {
    const reversed = resolveNominationSections(undefined)
      .slice()
      .reverse()
      .map((s, i) => ({ ...s, visible: true, order: i }));
    const entity = entityFitVars(model({ sections: reversed, title: text(300), sponsors: 0, slides: 0, chips: [], createdOn: null }), LIST);
    expect(fitStyleBytes(NOMINATION_FIT_ROOT, NOMINATION_FIT_IDS.entity, entity)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
    const content = contentFitVars({
      ...RICH,
      empty: ["catalysts", "updates", "related"],
      supporters: { ...RICH.supporters, comments: [text(900), text(900)] },
      shape: { ...CARMACK_SHAPE, rows: [{ title: text(300), description: text(400) }] },
      context: { ...CARMACK_CONTEXT, hook: text(500), subtitle: text(200) },
      voices: { title: text(80), subtitle: text(200), cards: [], hasMore: false, emptyMessage: text(60) },
      deepDiveLinks: [text(100), text(100), text(100)],
      voteRows: 1,
      statsSub: true,
      pledgesLatest: 1,
      pledgesPhone: -75,
      discuss: true,
      championed: false,
    });
    // The content fit is spread over two holes (`NOMINATION_FIT_IDS.content`), each under the limit.
    const ids = NOMINATION_FIT_IDS.content;
    const chunks = chunkFitVars(NOMINATION_FIT_ROOT, content, ids);
    expect(Object.keys(Object.assign({}, ...chunks))).toEqual(Object.keys(content));
    chunks.forEach((vars, i) => expect(fitStyleBytes(NOMINATION_FIT_ROOT, ids[i], vars)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT));
  });
});

describe("NOMINATION_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  it.each([NOMINATION_FIT_IDS.entity, ...NOMINATION_FIT_IDS.content])("hole %s: never while its <style> waits in React's hidden block, and once revealed", (id) => {
    expect(fitMatches(NOMINATION_FIT_ROOT, id, "inside")).toEqual({ waiting: false, inPlace: true });
  });
});
