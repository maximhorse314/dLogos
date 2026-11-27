import type { Episode } from "@/interfaces/episode";
import type { EpisodeCommentRow, EpisodeRatings } from "@/app/_shared/sections/episode/reads";
import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import { fitMatches } from "@/app/_shared/lib/__tests__/fitInPlace";
import {
  contentFitVars,
  DEFAULT_HEIGHTS,
  DEFAULT_SUMMARY,
  entityFitVars,
  EPISODE_FIT_IDS,
  EPISODE_FIT_ROOT,
  heroSummaryHeight,
  sectionHeights,
  type FitContent,
} from "../skeletonFit";

/** Prose of `count` words: it wraps at spaces, as a title, a summary or a comment does. */
const words = (count: number) => Array.from({ length: count }, () => "word").join(" ");

function comment(text: string, parent: string | null = null, id = String(Math.random())): EpisodeCommentRow {
  return {
    id,
    content: text,
    timestamp_ms: null,
    parent_comment_id: parent,
    created_at: "2026-10-01T00:00:00Z",
    ago: "1d ago",
    likes_count: 0,
    author: { id: "a", name: "Fan", username: "fan", slug: "fan", image_url: null, rating: null },
  } as EpisodeCommentRow;
}

function ratings(count: number, written: string[]): EpisodeRatings {
  return {
    average: count ? 4 : null,
    count,
    reviews: written.map((review, i) => ({ id: String(i), stars: 4, review, author: { name: "Fan", username: "fan" } })),
  } as unknown as EpisodeRatings;
}

/** The reference episode, JRE #2521 Aravind Srinivas: what the skeleton's defaults are measured on.
 *  Its text is stand-in words with the reference's line counts: four chapters take two lines on a
 *  phone (none from 640 px), every review and comment one line. */
const ARAVIND: FitContent = {
  hasTranscript: true,
  takeaways: Array.from({ length: 5 }, (_, i) => ({ text: words(40), tags: [], position: i, start_ms: 0 })),
  claims: Array.from({ length: 8 }, (_, i) => ({ claim: "c", verdict: "verified", explanation: "e", source_name: "", source_url: "", start_ms: 0, position: i })),
  chapters: [
    [5, 1000],
    [7, 670000],
    [5, 1815000],
    [7, 2139000],
    [10, 3361000],
    [8, 6170000],
    [4, 6683000],
    [9, 8469000],
    [8, 8828000],
  ].map(([count, start_ms], position) => ({ title: words(count), start_ms, position })),
  ratings: ratings(3, ["Great episode"]),
  comments: [comment("So good, thanks"), comment("Loved this one"), comment("wow"), comment("Best one this year")],
  followUps: 3,
  moreEpisodes: 12,
  campaignGuest: false,
};

const round = (h: { m: number; d: number }) => ({ m: Math.round(h.m), d: Math.round(h.d) });
const episode = (fields: Partial<Episode>) =>
  ({ title: "#2557 - Yakov Smirnoff", ai_summary: null, description: words(60), audio_url: "https://a/b.mp3", categories: [], tags: [], ...fields }) as unknown as Episode;

describe("the episode's skeleton fit", () => {
  it("reproduces the reference episode's measured heights (the skeleton's defaults)", () => {
    const heights = sectionHeights(ARAVIND);
    for (const id of Object.keys(DEFAULT_HEIGHTS) as (keyof typeof DEFAULT_HEIGHTS)[]) {
      expect([id, round(heights[id])]).toEqual([id, DEFAULT_HEIGHTS[id]]);
    }
    expect(contentFitVars(ARAVIND)).toEqual({});
  });

  it("hides what a sparse episode lacks and leads with its first section", () => {
    // That Corner ep. 1: two takeaways, no claims, eight chapters, one review, one comment, no follow-ups.
    const vars = contentFitVars({ ...ARAVIND, takeaways: ARAVIND.takeaways.slice(0, 2), claims: [], followUps: 0, comments: [comment("Great conversation!")] });
    expect(vars["--sk-d-fact-check"]).toBe("none");
    expect(vars["--sk-d-follow-ups"]).toBe("none");
    expect(vars["--sk-tk-m"]).toBe("526px");
    expect(vars["--sk-tk-d"]).toBe("300px");
    expect(vars["--sk-dc-d"]).toBe("284px");
    expect(Object.keys(vars).some((k) => k.startsWith("--sk-l-"))).toBe(false);

    // JRE #2557: no transcript, no breakdown, no ratings or comments: Reviews leads.
    const bare = contentFitVars({ ...ARAVIND, hasTranscript: false, takeaways: [], claims: [], chapters: [], ratings: ratings(0, []), comments: [] });
    expect(bare["--sk-l-reviews"]).toBe(1);
    expect(bare["--sk-d-takeaways"]).toBe("none");
    expect(bare["--sk-d-transcript"]).toBeUndefined();
    expect(bare["--sk-rv-d"]).toBe("121px");
    expect(bare["--sk-dc-d"]).toBe("211px");
  });

  it("counts text lines at each box's width, not by characters", () => {
    // A review's text box is 316 px on a phone, 678 px at 1440: nine words fit a phone's line, ten wrap.
    const review = (count: number) => sectionHeights({ ...ARAVIND, ratings: ratings(1, [words(count)]) }).reviews;
    expect(round(review(9))).toEqual(DEFAULT_HEIGHTS.reviews);
    expect(review(10).m - review(9).m).toBeCloseTo(22.75);
    expect(review(10).d).toBe(review(9).d);
    // A reply's box is 61 px narrower than its thread's: the same words take more lines.
    const thread = (text: string, reply: boolean) => sectionHeights({ ...ARAVIND, comments: reply ? [comment("x", null, "p"), comment(text, "p")] : [comment(text)] }).discussion.m;
    expect(thread(words(15), true) - thread("x", true)).toBeCloseTo(2 * 22.75);
    expect(thread(words(15), false) - thread("x", false)).toBeCloseTo(22.75);
    // A comment keeps its line breaks (`whitespace-pre-wrap`); a review's collapse to spaces.
    expect(thread("a\nb\nc", false) - thread("x", false)).toBeCloseTo(2 * 22.75);
    expect(review(1)).toEqual(sectionHeights({ ...ARAVIND, ratings: ratings(1, ["word\n"]) }).reviews);
    // A chapter's title wraps beside its timestamp on a phone, never from 640 px.
    const chapters = (title: string) => sectionHeights({ ...ARAVIND, chapters: [{ title, start_ms: 6170000, position: 0 }] }).chapters;
    expect(chapters(words(8)).m - chapters(words(7)).m).toBeCloseTo(18);
    expect(chapters(words(8)).d).toBe(chapters(words(7)).d);
  });

  it("sizes the hero from the episode", () => {
    const summary = { ai_summary: words(115), description: words(60) };
    expect(Math.round(heroSummaryHeight(summary, "m"))).toBe(DEFAULT_SUMMARY.m);
    expect(Math.round(heroSummaryHeight(summary, "d"))).toBe(DEFAULT_SUMMARY.d);
    expect(entityFitVars(episode({}), false)).toEqual({ "--sk-d-transcript": "none", "--sk-d-ask": "none", "--sk-sum-m": "121px", "--sk-sum-d": "121px" });
    // A short description shows whole: its own lines (16 px text, 358 / 776 px wide).
    expect(entityFitVars(episode({ description: words(12) }), true)).toMatchObject({ "--sk-sum-m": "72px", "--sk-sum-d": "48px" });
    // Titles wrap at spaces in the h1's own face: these fit one line on a phone, a longer one takes two.
    for (const title of ["#2521 - Aravind Srinivas", "Ep. 001- The FIRST of Many"]) expect(entityFitVars(episode({ title }), true)["--sk-ttl-m"]).toBeUndefined();
    expect(entityFitVars(episode({ title: "JRE MMA Show #186 with Sean Sharaf" }), true)["--sk-ttl-m"]).toBe(2);
    expect(entityFitVars(episode({ title: "John Carmack on AGI, Doom, and Building Alone" }), true)).toMatchObject({ "--sk-ttl-m": 2, "--sk-ttl-d": 2 });
    // No audio: the player's one-line note.
    expect(entityFitVars(episode({ audio_url: null }), true)["--sk-na"]).toBe(1);
    expect(entityFitVars(episode({}), true)["--sk-na"]).toBeUndefined();
  });

  it("stays under React's 500 B outlining threshold for the busiest episode", () => {
    const long = { ...ARAVIND, takeaways: ARAVIND.takeaways.slice(0, 1), claims: [], chapters: [], followUps: 0, moreEpisodes: 0, campaignGuest: true };
    const busiest = contentFitVars({ ...long, ratings: ratings(9, [words(180), words(180)]), comments: [comment(words(200)), comment(words(200), "x")] });
    const entity = entityFitVars(episode({ title: words(40), ai_summary: words(400), description: "d", audio_url: null, categories: ["technology"], tags: ["a"] }), false);
    const bare = contentFitVars({ ...ARAVIND, hasTranscript: false, takeaways: [], claims: [], chapters: [], followUps: 0, moreEpisodes: 0, ratings: ratings(0, []), comments: [] });
    for (const vars of [busiest, entity, bare]) {
      expect(fitStyleBytes(EPISODE_FIT_ROOT, EPISODE_FIT_IDS.content, vars)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
    }
    // The busiest entity writes every hero variable.
    expect(Object.keys(entity)).toEqual(expect.arrayContaining(["--sk-ttl-m", "--sk-ttl-d", "--sk-d-chips", "--sk-na", "--sk-sum-m", "--sk-sum-d"]));
  });
});

describe("EPISODE_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  it.each(Object.values(EPISODE_FIT_IDS))("hole %s: never while its <style> waits in React's hidden block, and once revealed", (id) => {
    expect(fitMatches(EPISODE_FIT_ROOT, id, "inside")).toEqual({ waiting: false, inPlace: true });
  });
});
