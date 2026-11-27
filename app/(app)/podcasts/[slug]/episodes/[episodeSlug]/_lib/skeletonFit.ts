import { resolveDisplayTaxonomy } from "@/constants/taxonomyDisplay";
import { formatMs } from "@/lib/episodes/time";
import type { Episode } from "@/interfaces/episode";
import type { EpisodeChapter, EpisodeClaim, EpisodeTakeaway } from "@/services/episodes";
import type { EpisodeCommentRow, EpisodeRatings } from "@/app/_shared/sections/episode/reads";
import { hiddenFitVars, type SkeletonFitVars } from "@/app/_shared/lib/skeletonFit";
import { lineCount, type FitFont } from "@/app/_shared/lib/textFit";

/**
 * THE EPISODE'S OWN SKELETON FIT — the values the shared skeleton fit (`app/_shared/lib/skeletonFit.ts`,
 * the mechanism and why) writes for an episode. Its sections keep a fixed order, so the fit hides what
 * the episode does not render, marks the first section shown (it sheds the column's top rule) and
 * sizes what varies: the hero's title, player and summary, each section's height from its rows. Two
 * holes write it, one per tier (`_components/regions.tsx`): the hero and the transcript sections from
 * the cached gate (entity), the rest from the sections' cached reads (content).
 *
 * Heights are px at a 390 px phone (`m`) and from the breakpoint where the section's layout widens
 * (`d`, measured at 1440 px). Text lines come from `lineCount` (`app/_shared/lib/textFit.ts`) at each
 * box's real width and font; the cards are one height (`TAKEAWAY_CARD_HEIGHT`, `FACT_CARD_HEIGHT`),
 * so their sections need only their counts.
 */

/** The page root the fit's rule targets. */
export const EPISODE_FIT_ROOT = "[data-episode-page]";
/** Each fit hole's `<style id>`, unique on the page: its rule applies once that `<style>` is in place (`fitRoot`). */
export const EPISODE_FIT_IDS = { entity: "fee", content: "fec" } as const;

export type ColumnSectionId =
  | "takeaways"
  | "fact-check"
  | "chapters"
  | "transcript"
  | "ask"
  | "reviews"
  | "discussion"
  | "follow-ups"
  | "more-episodes";

/** The short key a section's height variables use (`--sk-<key>-m`, `--sk-<key>-d`), to keep the rule small. */
export const HEIGHT_KEY = {
  takeaways: "tk",
  "fact-check": "fc",
  chapters: "ch",
  ask: "as",
  reviews: "rv",
  discussion: "dc",
  "follow-ups": "fu",
} as const satisfies Partial<Record<ColumnSectionId, string>>;

type Sized = keyof typeof HEIGHT_KEY;
export type SectionHeights = Record<Sized, { m: number; d: number }>;

type FitWidth = "m" | "d";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
/** `count` items of `size` with `gap` between them. */
const stack = (count: number, size: number, gap: number) => (count > 0 ? count * size + (count - 1) * gap : 0);

// ─── Text boxes ─────────────────────────────────────────────────────────────
// Each box's width and font, read from the components at 390 and 1440 px, signed out and in (the
// shell's sidebar leaves the episode's `max-w-6xl` frame its full width at 1440).

/** The hero's right column (title, summary): the frame's padding and, from `lg`, the artwork. */
const HERO_TEXT: Record<FitWidth, number> = { m: 358, d: 776 };
/** The section column: the frame's padding and, from `lg`, the rail. */
const COLUMN: Record<FitWidth, number> = { m: 358, d: 720 };

/** `EpisodeHero`'s h1: `font-author font-bold`, 30 px / 37.5 px lines on a phone, 48 px / 48 px from 640 px. */
const titleFont = (w: FitWidth): FitFont => ({ face: "author", weight: 700, size: w === "m" ? 30 : 48 });
/** The AI summary, a review, a comment, a chapter's title: `text-sm`. */
const SMALL: FitFont = { face: "sans", weight: 400, size: 14 };
/** The show's description: `text-base`, 24 px lines. */
const BODY: FitFont = { face: "sans", weight: 400, size: 16 };
/** `text-sm leading-relaxed`: the AI summary, a review, a comment. */
const RELAXED = 22.75;

/** A `white-space: normal` paragraph: line breaks and runs of spaces are one space. */
const flat = (text: string) => text.replace(/\s+/g, " ").trim();

// ─── Hero (entity) ──────────────────────────────────────────────────────────

/** Past this many characters the description clamps at three lines with a More (`EpisodeHero`). */
const DESCRIPTION_CLAMP = 260;

/** The hero's summary block, its top margin included: the AI summary (eyebrow, text, "From the
 *  show") or the show's description (three lines and More past 260 characters). */
export function heroSummaryHeight(episode: Pick<Episode, "ai_summary" | "description">, width: FitWidth): number {
  const description = episode.description ?? "";
  if (episode.ai_summary) {
    return 24 + 22.5 + lineCount(flat(episode.ai_summary), HERO_TEXT[width], SMALL) * RELAXED + (description ? 41 : 0);
  }
  if (!description) return 0;
  const lines = lineCount(flat(description), HERO_TEXT[width], BODY);
  if (description.length > DESCRIPTION_CLAMP) return 24 + Math.min(3, lines) * 24 + 25;
  return 24 + lines * 24;
}

/** Entity: the transcript sections, the hero's title lines, chips, player and summary. */
export function entityFitVars(episode: Episode, hasTranscript: boolean): SkeletonFitVars {
  const vars = hasTranscript ? {} : hiddenFitVars(["transcript", "ask"]);
  const titleM = lineCount(flat(episode.title), HERO_TEXT.m, titleFont("m"));
  const titleD = lineCount(flat(episode.title), HERO_TEXT.d, titleFont("d"));
  if (titleM !== 1) vars["--sk-ttl-m"] = titleM;
  if (titleD !== 1) vars["--sk-ttl-d"] = titleD;
  if (resolveDisplayTaxonomy(episode.categories ?? [], episode.tags ?? []).length > 0) vars["--sk-d-chips"] = "flex";
  // No audio: the player is a one-line note and the actions lose Share a moment (one row on a phone).
  if (!episode.audio_url) vars["--sk-na"] = 1;
  const summaryM = Math.round(heroSummaryHeight(episode, "m"));
  const summaryD = Math.round(heroSummaryHeight(episode, "d"));
  if (summaryM !== DEFAULT_SUMMARY.m) vars["--sk-sum-m"] = `${summaryM}px`;
  if (summaryD !== DEFAULT_SUMMARY.d) vars["--sk-sum-d"] = `${summaryD}px`;
  return vars;
}

/** The reference episode's summary block (the skeleton's default). */
export const DEFAULT_SUMMARY = { m: 361, d: 224 } as const;

// ─── Sections (content) ─────────────────────────────────────────────────────

/** A section header with its bottom margin: the title alone, or with a one- or two-line subtitle. */
const HEADER = { title: { m: 57.5, d: 72 }, subtitle: { m: 86.3, d: 100.8 }, wrapped: { m: 109, d: 100.8 } } as const;

export interface FitContent {
  hasTranscript: boolean;
  takeaways: EpisodeTakeaway[];
  claims: EpisodeClaim[];
  chapters: EpisodeChapter[];
  ratings: EpisodeRatings;
  comments: EpisodeCommentRow[];
  followUps: number;
  moreEpisodes: number;
  campaignGuest: boolean;
}

/** A chapter row (`ChapterList`): `py-2` around the 22 px timestamp or the title's 20 px lines. The
 *  title has the column less the row's padding (8), the timestamp (`font-mono text-xs`, 6.6 px a
 *  character, 14 px of padding and border) and the 12 px gap. */
function chapterRow(c: EpisodeChapter, w: FitWidth): number {
  const stamp = 14 + formatMs(c.start_ms).length * 6.6;
  return 16 + Math.max(22, lineCount(flat(c.title), COLUMN[w] - 8 - stamp - 12, SMALL) * 20);
}

/** A comment row: padding, the one-line meta row, its lines (`whitespace-pre-wrap`) and the actions.
 *  The text has the column less the 40 px avatar and its 12 px gap; a reply is indented 61 px more. */
function commentRows(comments: EpisodeCommentRow[], w: FitWidth): number {
  const topLevel = comments.filter((c) => !c.parent_comment_id);
  const byParent = new Map<string, EpisodeCommentRow[]>();
  for (const c of comments) if (c.parent_comment_id) byParent.set(c.parent_comment_id, [...(byParent.get(c.parent_comment_id) ?? []), c]);
  const row = (c: EpisodeCommentRow, reply: boolean) => 74.55 + lineCount(c.content, COLUMN[w] - 52 - (reply ? 61 : 0), SMALL) * RELAXED;
  // `divide-y`: a 1 px rule above every top-level thread but the first.
  return sum(topLevel.map((c, i) => (i > 0 ? 1 : 0) + row(c, false) + sum((byParent.get(c.id) ?? []).map((r) => row(r, true)))));
}

/** A written review's card: border, `p-5`, the name row and its margin, then its lines. */
const reviewCard = (review: string, w: FitWidth) => 70 + lineCount(flat(review), COLUMN[w] - 42, SMALL) * RELAXED;

/** Each sized section's height (body + header), for an episode's content. */
export function sectionHeights(c: FitContent): SectionHeights {
  const written = c.ratings.reviews.filter((r) => r.review);
  const reviewCards = (w: FitWidth) => stack(written.length, 0, 16) + sum(written.map((r) => reviewCard(r.review ?? "", w)));
  const chapterRows = (w: FitWidth) => sum(c.chapters.map((ch) => chapterRow(ch, w))) + Math.max(0, c.chapters.length - 1) * 4;
  const chips = Math.min(4, c.chapters.length);
  const topLevel = c.comments.filter((x) => !x.parent_comment_id).length;
  return {
    takeaways: {
      m: HEADER.title.m + stack(c.takeaways.length, 228, 12),
      d: HEADER.title.d + stack(Math.ceil(c.takeaways.length / 2), 228, 12),
    },
    "fact-check": {
      m: HEADER.wrapped.m + stack(c.claims.length, 243, 12),
      d: HEADER.wrapped.d + stack(Math.ceil(c.claims.length / 2), 243, 12),
    },
    chapters: {
      m: HEADER.subtitle.m + chapterRows("m"),
      d: HEADER.subtitle.d + chapterRows("d"),
    },
    // The input, then the suggestions (one chapter each, one per row).
    ask: {
      m: HEADER.wrapped.m + 50 + (chips ? 12 + stack(chips, 26, 8) : 0),
      d: HEADER.wrapped.d + 50 + (chips ? 12 + stack(chips, 26, 8) : 0),
    },
    reviews: {
      m: HEADER.subtitle.m + (written.length ? reviewCards("m") : 40),
      d: HEADER.subtitle.d + (written.length ? reviewCards("d") : 20),
    },
    discussion: {
      m: HEADER.subtitle.m + 73.8 + (topLevel ? 12 + commentRows(c.comments, "m") : 36),
      d: HEADER.subtitle.d + 73.8 + (topLevel ? 12 + commentRows(c.comments, "d") : 36),
    },
    // The nominees, then "Suggest someone else": one per row on a phone, three per row wider.
    "follow-ups": {
      m: 101.5 + c.followUps * (157.5 + 12) + 140,
      d: 100.8 + (c.followUps + 1 > 3 ? 177 + 12 + 140 : 177),
    },
  };
}

/** The reference episode's heights (the skeleton's defaults), from `sectionHeights` over its content. */
export const DEFAULT_HEIGHTS: SectionHeights = {
  takeaways: { m: 1246, d: 780 },
  "fact-check": { m: 2137, d: 1109 },
  chapters: { m: 532, d: 475 },
  ask: { m: 299, d: 291 },
  reviews: { m: 179, d: 194 },
  discussion: { m: 564, d: 579 },
  "follow-ups": { m: 750, d: 430 },
};

/** Content: the sections with nothing to render, the first one shown, each section's height, the campaign line. */
export function contentFitVars(c: FitContent): SkeletonFitVars {
  const present: Record<ColumnSectionId, boolean> = {
    takeaways: c.takeaways.length > 0,
    "fact-check": c.claims.length > 0,
    chapters: c.chapters.length > 0,
    transcript: c.hasTranscript,
    ask: c.hasTranscript,
    reviews: true,
    discussion: true,
    "follow-ups": c.followUps > 0,
    "more-episodes": c.moreEpisodes > 0,
  };
  const ids = Object.keys(present) as ColumnSectionId[];
  // The transcript sections are the entity half's to hide.
  const vars = hiddenFitVars(ids.filter((id) => !present[id] && id !== "transcript" && id !== "ask"));
  const lead = ids.find((id) => present[id]);
  if (lead && lead !== "takeaways") vars[`--sk-l-${lead}`] = 1;
  const heights = sectionHeights(c);
  for (const id of Object.keys(HEIGHT_KEY) as Sized[]) {
    if (!present[id]) continue;
    for (const width of ["m", "d"] as const) {
      const px = Math.round(heights[id][width]);
      if (px !== DEFAULT_HEIGHTS[id][width]) vars[`--sk-${HEIGHT_KEY[id]}-${width}`] = `${px}px`;
    }
  }
  if (c.campaignGuest) vars["--sk-d-camp"] = "block";
  return vars;
}
