import { mapPodcastToV3Meta } from "@/lib/podcast/v3Mappers";
import type { PodcastSectionCanonicalId } from "@/lib/podcast/sections";
import { resolveDisplayTaxonomy } from "@/constants/taxonomyDisplay";
import { hiddenFitVars, sectionFitVars, type SkeletonFitVars } from "@/app/_shared/lib/skeletonFit";
import { lineCount, textWidth, type FitFont } from "@/app/_shared/lib/textFit";
import type { PodcastPageModel } from "./pageModel";
import { nominationsSubtitle } from "./headings";

/**
 * THE SHOW'S OWN SKELETON FIT — the values the shared skeleton fit (`app/_shared/lib/skeletonFit.ts`,
 * the mechanism and why) writes for a show: its section order, the sections it doesn't render, the
 * hero's variable lines (entity), and the heights of the sections whose size follows their data: the
 * Guest Leaderboard, the Featured Episode and Latest Episodes (content). Text heights are `textFit`
 * line counts at each box's real width on a 390 px phone and at 1440 px; the box sizes are the
 * sections' own (measured with `npm run check:skeletons` on the demo shows, 2026-10-21). Two holes
 * write it, one per tier (`_components/regions.tsx`).
 */

/** The page root the fit's rule targets. */
export const PODCAST_FIT_ROOT = "[data-podcast-page]";
/** Each fit hole's `<style id>`, unique on the page: its rule applies once that `<style>` is in place (`fitRoot`). */
export const PODCAST_FIT_IDS = { entity: "fpe", content: "fpc" } as const;

/** Section ids that take a place in the list skeleton, in its default order, plus "similar". */
export type FitSectionId = PodcastSectionCanonicalId | "similar";

/** Social icons per row under the artwork (`grid-cols-4`). */
const SOCIALS_PER_ROW = 4;

/** A section subtitle on a phone (`SectionShell`: DM Sans 14 px, beside the collapse chevron in a 358 px container: 328 px). */
const SUBTITLE_FIT = { width: 328, font: { face: "dm", weight: 400, size: 14 } } as const;
/** The hero's description (`text-sm`, the system sans): 358 px on a 390 px phone; 640 px from 1152 px up
 *  (the 1088 px container less the artwork, the podium column and their gaps; under `max-w-2xl`). */
const DESC_FONT = { face: "sans", weight: 400, size: 14 } as const;
const DESC_WIDTH = { mobile: 358, desktop: 640 } as const;
/** A taxonomy chip (`TaxonomyChips`): its 12 px label, 8 px padding a side and a border, at most 160 px; 22 px tall. */
const CHIP_FONT = { face: "sans", weight: 400, size: 12 } as const;
const CHIP_HEIGHT = 22;

/** Rows of boxes `widths` packed into `width` px, `gap` px apart (a wrapping flex row). 0 for none. */
export function packedRows(widths: readonly number[], width: number, gap: number): number {
  let rows = 0;
  let used = 0;
  for (const w of widths) {
    if (rows === 0 || used + gap + w > width) {
      rows += 1;
      used = w;
    } else used += gap + w;
  }
  return rows;
}

/** The widths of a `TaxonomyChips` row of `labels` (the first `max`, then "+N"). */
function chipWidths(labels: readonly string[], max: number): number[] {
  const widths = labels.slice(0, max).map((label) => Math.min(160, textWidth(label, CHIP_FONT) + 18));
  if (labels.length > max) widths.push(textWidth(`+${labels.length - max}`, CHIP_FONT));
  return widths;
}

/** The description's lines (at most two: it is clamped), 0 for none. */
function descriptionLines(text: string, width: number): number {
  return text.trim() ? Math.min(2, lineCount(text, width, DESC_FONT)) : 0;
}

/**
 * Whether the hero's description overflows its two clamped lines (its "More"), on a phone and from
 * `md` up: the hero's own first paint and its skeleton fit read this one answer (`textFit` line counts);
 * the hero's probe corrects other widths after hydration.
 */
export function descriptionMore(text: string): { mobile: boolean; desktop: boolean } {
  return { mobile: lineCount(text, DESC_WIDTH.mobile, DESC_FONT) > 2, desktop: lineCount(text, DESC_WIDTH.desktop, DESC_FONT) > 2 };
}

/** Entity: the section order and what the layout hides, and the hero's variable lines. */
export function entityFitVars(model: PodcastPageModel, listIds: readonly FitSectionId[]): SkeletonFitVars {
  const shown = new Map(model.sections.map((s, i) => [s.entry.id as FitSectionId, i]));
  if ((model.podcast.page_config?.similar_pods ?? []).length > 0) shown.set("similar", model.sections.length);
  const vars = sectionFitVars(listIds, shown);

  const meta = mapPodcastToV3Meta(model.podcast);
  const socialRows = Math.ceil(meta.socialLinks.length / SOCIALS_PER_ROW);
  if (socialRows !== 1) vars["--sk-soc"] = socialRows;
  if (meta.hosts.length === 0 && !meta.host) vars["--sk-d-hosts"] = "none";
  const chips = chipWidths(resolveDisplayTaxonomy(meta.genreTags, meta.tags).map((c) => c.label), 6);
  const chipRows = { m: packedRows(chips, DESC_WIDTH.mobile, 6), d: packedRows(chips, DESC_WIDTH.desktop, 6) };
  if (chipRows.m === 0) vars["--sk-d-chips"] = "none";
  else {
    if (chipRows.m !== 1) vars["--sk-ch-m"] = chipRows.m;
    if (chipRows.d !== 1) vars["--sk-ch-d"] = chipRows.d;
  }
  const lines = { m: descriptionLines(meta.zeitgeistBio, DESC_WIDTH.mobile), d: descriptionLines(meta.zeitgeistBio, DESC_WIDTH.desktop) };
  if (lines.m !== 2) vars["--sk-dl-m"] = lines.m;
  if (lines.d !== 2) vars["--sk-dl-d"] = lines.d;
  const more = descriptionMore(meta.zeitgeistBio);
  if (more.mobile) vars["--sk-more-m"] = "block";
  if (more.desktop) vars["--sk-more-d"] = "block";
  if (!model.heroStatsLine) vars["--sk-d-stats"] = "none";
  if (!model.visible("nominations")) vars["--sk-d-podium"] = "none";
  const boardSubtitleLines = lineCount(nominationsSubtitle(model), SUBTITLE_FIT.width, SUBTITLE_FIT.font);
  if (boardSubtitleLines > 1) vars["--sk-nom-sub"] = boardSubtitleLines;
  return vars;
}

// ─── Content: the sections whose height follows their data ─────────────────────────────────────

/** A height on a phone (`m`, 390 px) and from `md` up (`d`, 1440 px). */
export type Heights = { m: number; d: number };

/**
 * A section's header less its skeleton's (`SectionHeaderSkeleton`: a title bone and a subtitle bone),
 * measured: a title alone is 40 / 22 px shorter; with a subtitle the header is 12 px shorter on a phone
 * and 7 px taller from `md` up, each further phone line 22.75 px; a header action (the board's
 * Nominate) stacks under the title on a phone (+58 px).
 */
export function headerDelta(subtitle: string | null | undefined, action = false): Heights {
  const lines = subtitle ? lineCount(subtitle, SUBTITLE_FIT.width, SUBTITLE_FIT.font) : 0;
  return { m: (lines > 0 ? -12 + (lines - 1) * 22.75 : -40) + (action ? 58 : 0), d: lines > 0 ? 7 : -22 };
}

/** The Guest Leaderboard's first page, as the board renders it (`LeaderboardBody`). */
export interface BoardFit {
  subtitle: string;
  /** Money badges per row, in order (0–2: pledged where the pledging UI is on, boosted). */
  badges: readonly number[];
  /** The Frontrunners card (three ranked rows). */
  top3: boolean;
  /** "Show more". */
  more: boolean;
}

/** A table row: 64 px (the 40 px avatar), taller by each money badge stacked under the votes. */
const boardRowHeight = (badges: number) => (badges === 0 ? 64 : 46 + badges * 28 + (badges - 1) * 6);

/**
 * The board's skeleton body (`LeaderboardBodySkeleton`, clipped to it): the controls (50), the rows
 * (cards on a phone, 82.25 px each and 8 apart; the table from `md` up: its border, header row, rows
 * and dividers), the Frontrunners card, "Show more" (54), the Nominate link (40); plus the header's
 * difference.
 */
export function boardHeights(board: BoardFit): Heights {
  const n = board.badges.length;
  const header = headerDelta(board.subtitle, true);
  const tail = 50 + (board.more ? 54 : 0) + 40;
  const m = (board.top3 ? 262 : 0) + tail + n * 82.25 + (n - 1) * 8;
  const d = (board.top3 ? 316 : 0) + tail + 2 + 41 + board.badges.reduce((sum, b) => sum + boardRowHeight(b), 0) + (n - 1);
  return { m: m + header.m, d: d + header.d };
}

/** Latest Episodes' first page: its cards (one height each: the artwork square plus 144 px) and "Show more". */
export interface EpisodesFit {
  subtitle: string | null;
  shown: number;
  more: boolean;
}

/** Rows of cards per breakpoint (1 / 2 / 3 columns), and the rest of the body: the "Show more" block
 *  (110 px) and the header's difference. The skeleton draws the cards' squares (`EpisodesBodySkeleton`). */
export function episodesFit(episodes: EpisodesFit): { rows: { m: number; s: number; d: number }; extra: Heights } {
  const header = headerDelta(episodes.subtitle);
  const more = episodes.more ? 110 : 0;
  return {
    rows: { m: episodes.shown, s: Math.ceil(episodes.shown / 2), d: Math.ceil(episodes.shown / 3) },
    extra: { m: more + header.m, d: more + header.d },
  };
}

/** Latest Episodes' skeleton without a fit: a full first page (six cards) and "Show more", no subtitle. */
export const EPISODES_DEFAULT = episodesFit({ subtitle: null, shown: 6, more: true });

/** One featured episode, as `EpisodeHero` (compact) and `BreakdownGlance` render it. */
export interface SpotlightEpisodeFit {
  title: string;
  /** The stats strip's values (favourites always, then the others with signal). */
  stats: readonly string[];
  /** The campaign line's text, or null. */
  campaign: string | null;
  /** The episode's taxonomy labels. */
  chips: readonly string[];
  audio: boolean;
  /** The breakdown at a glance: its chapters (title, clock time), the cards' texts (null where a card is absent). */
  glance: { chapters: ReadonlyArray<{ title: string; time: string }>; summary: string | null; takeaway: string | null; claims: boolean };
}

const STAT_FONT: FitFont = { face: "sans", weight: 600, size: 14 };
const CAMPAIGN_FONT: FitFont = { face: "sans", weight: 600, size: 11, tracking: 0.55 };
const SPOT_TITLE_FONT: FitFont = { face: "author", weight: 700, size: 24 };
const CHAPTER_FONT: FitFont = { face: "sans", weight: 400, size: 13 };
const GLIMPSE_FONT: FitFont = { face: "sans", weight: 400, size: 12 };

const stack = (heights: readonly number[], gap: number) => (heights.length === 0 ? 0 : heights.reduce((a, b) => a + b, 0) + gap * (heights.length - 1));

/** A glance card (`InsideCard`, `width` px): padding and border 34, its title row 20 and 8, then its
 *  glimpse: two clamped 19.5 px lines of text, or the verdict counts (16, `text` null). */
const glanceCard = (text: string | null, width: number) => 62 + (text === null ? 16 : Math.min(2, lineCount(text, width - 34, GLIMPSE_FONT)) * 19.5);

/** The compact chapter list in a `width` px column: each row 12 px of padding and the taller of its
 *  time button (22) and its title's lines (17.875), 2 px apart. */
function chapterRows(chapters: ReadonlyArray<{ title: string; time: string }>, width: number): number {
  return stack(
    chapters.map((c) => 12 + Math.max(22, lineCount(c.title, width - 32 - (c.time.length * 7.2 + 14), CHAPTER_FONT) * 17.875)),
    2,
  );
}

/** The breakdown at a glance after its 32 px margin; 0 when it renders nothing. With cards, the
 *  chapters sit beside them from `md` up (the cards set the row, at least 192 px) and over them on a
 *  phone; more than six chapters scroll in 288 px. */
function glanceHeights(glance: SpotlightEpisodeFit["glance"]): Heights {
  // Each card's glimpse text, null for the verdict counts (`glanceCard`).
  const cards = [glance.summary ?? undefined, glance.takeaway === null ? undefined : `“${glance.takeaway}”`, glance.claims ? null : undefined].filter(
    (t): t is string | null => t !== undefined,
  );
  if (glance.chapters.length === 0 && cards.length === 0) return { m: 0, d: 0 };
  if (glance.chapters.length === 0) {
    return { m: 32 + stack(cards.map((t) => glanceCard(t, 358)), 12), d: 32 + Math.max(...cards.map((t) => glanceCard(t, 354))) };
  }
  const column = (width: number) => (glance.chapters.length > 6 ? 288 : 24.5 + chapterRows(glance.chapters, width) + 40);
  if (cards.length === 0) return { m: 32 + column(358), d: 32 + Math.max(192, column(1088)) };
  return {
    m: 32 + column(358) + 24 + stack(cards.map((t) => glanceCard(t, 358)), 12),
    d: 32 + Math.max(192, stack(cards.map((t) => glanceCard(t, 288)), 12)),
  };
}

/** One featured episode: the hero (the artwork column beside the title column from `md` up, over it
 *  on a phone) and its glance. */
export function spotlightEpisodeHeights(e: SpotlightEpisodeFit): Heights {
  const statRows = packedRows(e.stats.map((v) => 22 + textWidth(v, STAT_FONT)), 200, 16);
  const campaign = e.campaign ? 12 + lineCount(e.campaign.toUpperCase(), 200, CAMPAIGN_FONT) * 16.5 : 0;
  const left = 200 + 12 + statRows * 20 + Math.max(0, statRows - 1) * 8 + campaign;
  const chips = chipWidths(e.chips, 3);
  const chipBlock = (width: number) => (chips.length === 0 ? 0 : 12 + packedRows(chips, width, 4) * (CHIP_HEIGHT + 4) - 4);
  // The title, the meta line (12 + 20), the chips, the player (16 + its height), the actions (12 + 36).
  const right = (title: number, width: number, player: number) => title + 32 + chipBlock(width) + 16 + player + 48;
  const glance = glanceHeights(e.glance);
  return {
    m: left + 24 + right(lineCount(e.title, 358, SPOT_TITLE_FONT) * 30, 358, e.audio ? 78.5 : 46) + glance.m,
    d: Math.max(left, right(36, 864, e.audio ? 86.5 : 46)) + glance.d,
  };
}

/** The Featured Episode's body (its episodes 56 px apart) plus the header's difference. */
export function spotlightHeights(subtitle: string, episodes: readonly SpotlightEpisodeFit[]): Heights {
  const each = episodes.map(spotlightEpisodeHeights);
  const header = headerDelta(subtitle);
  return { m: stack(each.map((h) => h.m), 56) + header.m, d: stack(each.map((h) => h.d), 56) + header.d };
}

/** What the content fit reads: the sections with nothing to render, the pledge line, and the
 *  data-sized sections (null where the section is not on the page). */
export interface PodcastFitContent {
  empty: readonly FitSectionId[];
  pledgeLine: boolean;
  board: BoardFit | null;
  episodes: EpisodesFit | null;
  spotlight: { subtitle: string; episodes: readonly SpotlightEpisodeFit[] } | null;
}

const px = (n: number) => `${Math.round(n * 10) / 10}px`;

/** Content: the sections that render nothing for want of data, the pledge line, and the heights of
 *  the board, the Featured Episode and Latest Episodes. */
export function contentFitVars(c: PodcastFitContent): SkeletonFitVars {
  const vars = hiddenFitVars(c.empty);
  if (!c.pledgeLine) vars["--sk-d-pledge"] = "none";
  if (c.board && c.board.badges.length > 0) {
    const h = boardHeights(c.board);
    vars["--sk-nb-m"] = px(h.m);
    vars["--sk-nb-d"] = px(h.d);
  }
  if (c.spotlight && c.spotlight.episodes.length > 0) {
    const h = spotlightHeights(c.spotlight.subtitle, c.spotlight.episodes);
    vars["--sk-sp-m"] = px(h.m);
    vars["--sk-sp-d"] = px(h.d);
  }
  if (c.episodes && c.episodes.shown > 0) {
    const { rows, extra } = episodesFit(c.episodes);
    if (rows.m !== EPISODES_DEFAULT.rows.m) vars["--sk-er-m"] = rows.m;
    if (rows.s !== EPISODES_DEFAULT.rows.s) vars["--sk-er-s"] = rows.s;
    if (rows.d !== EPISODES_DEFAULT.rows.d) vars["--sk-er-d"] = rows.d;
    if (extra.m !== EPISODES_DEFAULT.extra.m) vars["--sk-ex-m"] = px(extra.m);
    if (extra.d !== EPISODES_DEFAULT.extra.d) vars["--sk-ex-d"] = px(extra.d);
  }
  return vars;
}
