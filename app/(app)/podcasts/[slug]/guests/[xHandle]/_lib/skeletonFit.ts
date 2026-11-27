import { defaultVisibilityFor, type NominationSectionId } from "@/lib/nomination/sections";
import { railHeadline } from "./railHeadline";
import type { NominationCatalyst } from "@/services/catalysts";
import { sectionFitVars, type SkeletonFitVars } from "@/app/_shared/lib/skeletonFit";
import { selectCarouselTemplates } from "@/lib/share-templates/heroCarousel";
import { buildChampionActions } from "@/lib/nomination/championHubLogic";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import { pickRallyTarget } from "../_components/sections/catalysts/rally";
import { lineCount, textWidth, type FitFont } from "@/app/_shared/lib/textFit";
import type { NominationPageModel } from "./pageModel";

/**
 * THE NOMINATION'S OWN SKELETON FIT — the values the shared skeleton fit (`app/_shared/lib/skeletonFit.ts`,
 * the mechanism and why) writes for a nomination: the section order and visibility from its
 * `page_config`, the hero's variable parts, and the heights of the sections whose height follows
 * their rows. Two holes write it, one per tier (`_components/regions.tsx`): the layout, the hero and
 * the context from the cached `core` (entity), the rest from the sections' cached reads (content).
 *
 * Heights are px at a 390 px phone (`m`) and at 1440 px (`d`), measured on JRE × Saylor and
 * Modern Wisdom × Bryan Johnson; text lines are guessed from length at the measured widths.
 */

/** The page root the fit's rule targets. */
export const NOMINATION_FIT_ROOT = "[data-nomination-page]";
/** Each fit hole's `<style id>`, unique on the page: its rule applies once that `<style>` is in place (`fitRoot`). */
export const NOMINATION_FIT_IDS = { entity: "fne", content: ["fn0", "fn1"] } as const;

/** Lines of a heading at `perLine` characters, wrapped at spaces as the browser does. */
export function wrappedLines(text: string, perLine: number): number {
  let count = 1;
  let used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const width = used ? used + 1 + word.length : word.length;
    if (used && width > perLine) {
      count += 1;
      used = word.length;
    } else used = width;
  }
  return count;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const px = (value: number) => `${Math.round(value)}px`;

/** Rows of chips `widths` packed into `width` px with a 4 px gap. */
function packedRows(widths: number[], width: number): number {
  let rows = widths.length ? 1 : 0;
  let used = 0;
  for (const w of widths) {
    if (used && used + 4 + w > width) {
      rows += 1;
      used = w;
    } else used = used ? used + 4 + w : w;
  }
  return rows;
}

// ─── Entity: layout, hero, context ─────────────────────────────────────────

/** The hero title's line heights and characters per line (36 px on a phone, 56 px at 1440). */
const TITLE = { m: { line: 38.16, perLine: 24 }, d: { line: 56, perLine: 38 } } as const;

/** The reference nomination's Champion Hub (six acts, a milestone): the skeleton's default. */
export const HUB_DEFAULTS = { m: 762, d: 477 } as const;

/** The reference nomination's hero (the skeleton's defaults): a two- / three-line title, two rows
 *  of chips on a phone and one at 1440. */
export const HERO_DEFAULTS = { titleM: 3, titleD: 2, chipsM: 2, chipsD: 1 } as const;

export function heroTitle(model: NominationPageModel): string {
  return model.core.metadataRow?.custom_title || `Get ${model.nomineeName} on ${model.core.podcast.name || ""}`;
}

/** Entity: the list's order and what the layout (or the cached `core`) leaves out, the hero, the
 *  breadcrumbs' "created on" line. `listIds` is the list skeleton's slots in their default order. */
export function entityFitVars(model: NominationPageModel, listIds: readonly NominationSectionId[]): SkeletonFitVars {
  const inList = model.sections.map((s) => s.id).filter((id) => listIds.includes(id));
  const place = new Map(inList.map((id, i) => [id, i]));
  const sponsorShown = model.visible("sponsor") && model.core.sponsors.length > 0;
  const shown = new Map(
    inList.flatMap((id) => {
      if (!model.visible(id)) return [];
      if (id === "pledges" && !model.pledgeReady) return [];
      if (id === "sponsor" && !sponsorShown) return [];
      return [[id, place.get(id)!] as const];
    }),
  );
  const vars = sectionFitVars(listIds, shown);

  if (!sponsorShown) vars["--sk-d-hsp"] = "none";
  const title = heroTitle(model);
  const titleM = wrappedLines(title, TITLE.m.perLine);
  const titleD = wrappedLines(title, TITLE.d.perLine);
  if (titleM !== HERO_DEFAULTS.titleM) vars["--sk-tt-m"] = titleM;
  if (titleD !== HERO_DEFAULTS.titleD) vars["--sk-tt-d"] = titleD;
  // A chip is its label (12 px, ~7 px a glyph) plus its padding, at most 160 px; four at most.
  const chipWidths = model.taxonomy.slice(0, 4).map((c) => Math.min(160, 18 + c.label.length * 7));
  const chipsM = packedRows(chipWidths, 342);
  const chipsD = packedRows(chipWidths, 860);
  if (chipsM === 0) vars["--sk-d-chips"] = "none";
  else {
    if (chipsM !== HERO_DEFAULTS.chipsM) vars["--sk-ch-m"] = chipsM;
    if (chipsD !== HERO_DEFAULTS.chipsD) vars["--sk-ch-d"] = chipsD;
  }
  // No share cards: the guest » show pairing instead of the carousel.
  const slides = selectCarouselTemplates((model.core.shareTemplates ?? []) as { slot: number; hero_order: number | null; image_url: string }[]);
  if (slides.length === 0) {
    vars["--sk-d-car"] = "none";
    vars["--sk-d-pair"] = "block";
  }
  if (!model.createdOn) vars["--sk-d-made"] = "none";
  // The Champion Hub's acts (signed out: none done), from the page's own gates (`_lib/championHub.ts`).
  const tiles = buildChampionActions({
    hasVoted: false,
    hasComment: false,
    hasBoosted: false,
    boostAvailable: model.boostReady,
    pledgeAvailable: model.pledgeReady,
    cardsAvailable: model.visible("share"),
    questionsAvailable: model.visible("shape"),
    highlightsAvailable: model.visible("voices"),
  }).filter((a) => a.id !== "share").length;
  const milestone = getFOMOMilestone(model.core.signatureCount || 0) > 0;
  const hubTitle = `Help get ${model.nomineeName} on ${model.core.podcast.name || "this podcast"}`;
  const hub = { m: hubHeight(tiles, milestone, "m", hubTitle), d: hubHeight(tiles, milestone, "d", hubTitle), i: hubHeight(tiles, milestone, "i", hubTitle) };
  for (const w of ["m", "d"] as const) if (Math.round(hub[w]) !== HUB_DEFAULTS[w]) vars[`--sk-hb-${w}`] = px(hub[w]);
  if (Math.round(hub.i) !== Math.round(hub.d)) vars["--sk-hb-i"] = px(hub.i);

  // The stats card and the live band (`PulseSection`): which of the two show. The band shows once
  // the pair has activity; its votes are the nearest cached sign of that.
  const showStats = model.visible("stats");
  const showBand = model.visible("activity_chiron") && (model.core.signatureCount || 0) > 0;
  if (!showStats && !model.visible("activity_chiron")) vars["--sk-d-pulse"] = "none";
  else {
    if (showStats !== PULSE_DEFAULTS.stats) vars["--sk-d-stats"] = showStats ? "block" : "none";
    if (showBand !== PULSE_DEFAULTS.band) vars["--sk-d-band"] = showBand ? "flex" : "none";
  }
  // The vote card: the count headline unless pledging leads it (`railHeadline`), the Pledge / Boost row.
  const headline = railHeadline({ pledgeReady: model.pledgeReady, pledgeStats: model.core.pledgeStats as Record<string, unknown> | null, signatureCount: model.core.signatureCount || 0 });
  if (headline.kind !== "pledges") vars["--sk-vh"] = "128px";
  if (!model.pledgeReady && !model.boostReady) vars["--sk-d-vb"] = "none";
  return vars;
}

/** Whether the pulse skeleton shows the stats card and the band by default (the layout's defaults;
 *  the band shows wherever the chiron is on, as on any nomination with votes). */
export const PULSE_DEFAULTS = { stats: defaultVisibilityFor("stats"), band: defaultVisibilityFor("activity_chiron") } as const;

// ─── Content: what the sections hold ────────────────────────────────────────

/** A width the fit sizes for: a 390 px phone (`m`), 1440 px signed out (`d`), and 1440 px signed in
 *  (`i`), whose shell's sidebar narrows the main column from 924 to 860 px (`html[data-auth=in]`). */
export type FitWidth = "m" | "d" | "i";
/** A catalyst's "why" (`styles.commentText`): 12 px / 16 px lines in the phone rail's card (244 px
 *  of text), 14 px / 20 px in a third of the 1440 column (three cards, 20 px gaps, 16 px padding). */
const CATALYST_WHY: Record<FitWidth, { width: number; font: FitFont; line: number }> = {
  m: { width: 244, font: { face: "sans", weight: 400, size: 12 }, line: 16 },
  d: { width: (924 - 40) / 3 - 32, font: { face: "sans", weight: 400, size: 14 }, line: 20 },
  i: { width: (860 - 40) / 3 - 32, font: { face: "sans", weight: 400, size: 14 }, line: 20 },
};

/** A catalyst card's height: the parts it renders (`CatalystCard`), the "why" clamped at three lines. */
export function catalystCardHeight(c: NominationCatalyst, width: FitWidth): number {
  const m = width === "m";
  let h = m ? 255 : 266;
  if (!c.descriptor) h -= m ? 21 : 20;
  if (c.social_links.length === 0) h -= 40;
  if (!pickRallyTarget(c.social_links)) h -= 44;
  const why = (c.comment ?? "").trim();
  const whyFit = CATALYST_WHY[width];
  if (why) h += 12 + 21 + Math.min(3, lineCount(why, whyFit.width, whyFit.font)) * whyFit.line;
  if (c.supported && c.support_proof_url) h += 23;
  if ((c.rally_count ?? 0) >= 3) h += 20.5;
  return h;
}

/** Catalysts' body: one swipe rail on a phone (the tallest card), rows of three at 1440; a Show more past a page. */
export function catalystsBody(catalysts: NominationCatalyst[], total: number, width: FitWidth): number {
  const page = catalysts.slice(0, 12);
  const more = total > page.length ? 70 : 0;
  if (width === "m") return Math.max(0, ...page.map((c) => catalystCardHeight(c, "m"))) + 28 + more;
  const rows: number[] = [];
  for (let i = 0; i < page.length; i += 3) rows.push(Math.max(...page.slice(i, i + 3).map((c) => catalystCardHeight(c, width))));
  return sum(rows) + Math.max(0, rows.length - 1) * 20 + more;
}

// ─── Text-sized sections: frame, header and body from their own words ─────────
// These size the section skeleton's body box (`SectionSkeleton`'s `bodyClassName`): the section's
// final height minus what the skeleton draws above the box. Lines come from `lineCount`
// (`app/_shared/lib/textFit.ts`), at each width's real column.

/** The main column at each width (the shell's padding and, signed in at 1440, its sidebar). */
const COLUMN: Record<FitWidth, number> = { m: 342, d: 924, i: 860 };
/** The section frame above a header (`pt-10 sm:pt-16`, the 1 px border). */
const frameTop = (w: FitWidth) => (w === "m" ? 41 : 65);
/** What a section skeleton draws above its body box: the heading bones (54) and the gap (32). */
const SKELETON_HEADING = 86;
const titleFont = (w: FitWidth): FitFont => {
  const size = w === "m" ? 22 : 28;
  return { face: "author", weight: 550, size, tracking: -0.015 * size };
};
const SUBTITLE_FONT: FitFont = { face: "dm", weight: 400, size: 14 };

/** A `SectionShell` header: its title, subtitle, whether it is editable (an empty subtitle still
 *  takes its 6 px margin) and the width of a header button (beside the title from 640 px, under it on a phone). */
export interface ShellHeading {
  title: string;
  subtitle?: string | null;
  editable: boolean;
  right?: number;
}

/** `SectionShell`'s header and the margin under it. */
export function shellHeaderHeight(h: ShellHeading, w: FitWidth): number {
  const m = w === "m";
  const width = COLUMN[w] - (!m && h.right ? h.right + 16 : 0);
  let height = lineCount(h.title, width, titleFont(w)) * (m ? 25.3 : 32.2);
  if (h.subtitle || h.editable) height += 6 + (h.subtitle ? lineCount(h.subtitle, width, SUBTITLE_FONT) * 22.75 : 0);
  if (h.right) height = m ? height + 16 + 36 : Math.max(height, 36);
  return height + (m ? 20 : 32);
}

/** Markdown down to the words it shows (the context section's estimate strips the same marks). */
const plain = (markdown: string) => markdown.replace(/[*_`#>]|\[|\]\([^)]*\)/g, "").trim();

const BODY_FONT: FitFont = { face: "sans", weight: 400, size: 16 };

/** Unclipped prose (`prose`, 16 px / 26 px lines, `breaks`): its paragraphs and the 20 px between them. */
function proseHeight(markdown: string, width: number): number {
  const paragraphs = markdown
    .split(/\n\s*\n/)
    .map((p) => plain(p))
    .filter(Boolean);
  return sum(paragraphs.map((p) => lineCount(p, width, BODY_FONT) * 26)) + Math.max(0, paragraphs.length - 1) * 20;
}

export interface ContextFit {
  title: string;
  subtitle: string | null;
  hook: string | null;
  /** "Why this matters" without its sources. */
  body: string;
  /** Whether the body is clipped at 200 px with the Show more pill, per width (`ContextSection`'s own estimate). */
  clipped: { m: boolean; d: boolean };
  /** Nothing to say: the "No context yet" box. */
  empty: boolean;
}

/** The context section's body box: the header, the guest and show cards (stacked below 768 px), the
 *  empty box, the hook, the "why" (clipped at 200 px + the pill, or whole). */
export function contextBody(c: ContextFit, w: FitWidth): number {
  const m = w === "m";
  const col = COLUMN[w];
  let h = shellHeaderHeight({ title: c.title, subtitle: c.subtitle, editable: true }, w) + (m ? 301 : 142.5);
  if (c.empty) h += 16 + 60 + lineCount("No context yet for this conversation.", col - 48, { face: "dm", weight: 400, size: 16 }) * 24;
  if (c.hook) h += 16 + 32 + lineCount(plain(c.hook), col - 36, { face: "sans", weight: 600, size: 14 }) * 22.75;
  if (c.body) h += 16 + (c.clipped[m ? "m" : "d"] ? 262 : proseHeight(c.body, col));
  return h - SKELETON_HEADING;
}

/** One card of the voices masonry, by what sets its height. */
export type VoiceFitCard =
  | { kind: "youtube" | "video"; comment: string | null }
  | { kind: "tweet"; comment: string | null; text: string; media: number | null; quoted: boolean }
  | { kind: "reddit"; comment: string | null; title: string }
  | { kind: "embed" | "missing"; comment: string | null }
  | { kind: "link"; description: string | null };

export interface VoicesFit {
  title: string;
  subtitle: string;
  cards: VoiceFitCard[];
  /** A next page exists (its pill shows when page one fits unclipped). */
  hasMore: boolean;
  emptyMessage: string;
}

const META_FONT: FitFont = { face: "sans", weight: 400, size: 14 };

/** A card's height at column width `cw` (`app/_shared/sections/voices/cards.tsx`): the embed and the
 *  meta block (the curator row and the row's description). A tweet is react-tweet's parts. */
export function voiceCardHeight(c: VoiceFitCard, cw: number): number {
  if (c.kind === "link") {
    const lines = c.description ? Math.min(3, lineCount(c.description, cw - 34, { face: "sans", weight: 400, size: 12 })) : 0;
    return 64 + lines * 19.5;
  }
  const inner = cw - 2;
  const meta = 52 + (c.comment ? 8 + lineCount(c.comment, inner - 72, META_FONT) * 22.75 : 0);
  let embed: number;
  if (c.kind === "youtube" || c.kind === "video") embed = (inner * 9) / 16;
  else if (c.kind === "tweet") {
    const text = inner - 32;
    embed =
      24 + 60 + (c.text ? lineCount(c.text, text, { face: "sans", weight: 400, size: 20 }) * 24 : 0) +
      (c.media ? 12 + text * c.media + 2 : 0) + (c.quoted ? 110 : 0) + 34 + 41 + 40;
  } else if (c.kind === "reddit") embed = 32 + 36 + lineCount(c.title, inner - 32, { face: "sans", weight: 500, size: 16 }) * 22 + 28;
  else if (c.kind === "missing") embed = 120;
  else embed = 560;
  return 2 + embed + meta;
}

/** The masonry's height: one column below 768 px, else two balanced columns (break-inside-avoid,
 *  1.5 rem under each card but the last in a column). */
function masonryHeight(heights: number[], twoColumns: boolean): number {
  const column = (hs: number[]) => (hs.length ? sum(hs) + (hs.length - 1) * 24 : 0);
  if (!twoColumns) return column(heights);
  let best = column(heights);
  for (let k = 1; k <= heights.length; k++) best = Math.min(best, Math.max(column(heights.slice(0, k)), column(heights.slice(k))));
  return best;
}

/** The voices section's body box: the header (Submit Highlight beside or under it), the filter pills,
 *  page one clipped at 600 px (the pill when it clips or a next page exists), or the empty box. */
export function voicesBody(v: VoicesFit, w: FitWidth): number {
  const m = w === "m";
  const col = COLUMN[w];
  let body: number;
  if (v.cards.length === 0) body = 152 + lineCount(v.emptyMessage, Math.min(448, col - 52), { face: "dm", weight: 400, size: 16 }) * 24 - 24;
  else {
    const cw = m ? col : (col - 24) / 2;
    const content = masonryHeight(v.cards.map((c) => voiceCardHeight(c, cw)), !m);
    body = Math.min(600, content) + (content > 600 || v.hasMore ? 38 : 0);
  }
  return shellHeaderHeight({ title: v.title, subtitle: v.subtitle, editable: false, right: 123 }, w) + (m ? 40 : 36) + 24 + 16 + body - SKELETON_HEADING;
}

export interface ShapeFitRow {
  title: string;
  description?: string | null;
  /** An AI suggestion with no votes: listed under "Suggested" (`ShapeBody`). */
  suggested?: boolean;
}

export interface ShapeFit {
  title: string;
  subtitle: string;
  /** The rows in the order the section opens on (most upvoted). */
  rows: ShapeFitRow[];
  /** The empty state's hint (`SHAPE_EMPTY_HINT`). */
  emptyHint: string;
}

const SHAPE_TITLE_FONT: FitFont = { face: "sans", weight: 400, size: 17 };
const SHAPE_DESC_FONT: FitFont = { face: "sans", weight: 400, size: 15 };

/** Shape's body box: the header ("Suggest a topic or question" beside or under it), the tabs, the
 *  first three rows (the type icon, the title, a two-line description peek and its Read more), the
 *  "Suggested" label, the Show more pill when there are more; or the empty state. */
export function shapeBody(s: ShapeFit, width: FitWidth): number {
  const m = width === "m";
  const gap = m ? 16 : 20;
  // The row: rank (20), the content, the vote and share buttons (79); the title sits beside the 16 px icon.
  const content = COLUMN[width] - 20 - gap - 79 - gap;
  const shown = s.rows.slice(0, 3);
  const row = (r: ShapeFitRow, first: boolean) => {
    const desc = (r.description ?? "").trim();
    const text =
      lineCount(r.title, content - 24, SHAPE_TITLE_FONT) * 23.375 +
      (desc ? 6 + Math.min(2, lineCount(desc, content, SHAPE_DESC_FONT)) * 24.375 + (desc.length > 120 ? 23.5 : 0) : 0);
    return (first ? 8 : 21) + Math.max(32, text) + 20;
  };
  const claimed = shown.filter((r) => !r.suggested);
  const suggested = shown.filter((r) => r.suggested);
  let body: number;
  if (shown.length === 0) body = 252 + (lineCount(s.emptyHint, COLUMN[width], { face: "sans", weight: 400, size: 14 }) - 1) * 20;
  else
    body =
      sum(claimed.map((r, i) => row(r, i === 0))) +
      (suggested.length ? 40 + sum(suggested.map((r, i) => row(r, i === 0))) : 0) +
      (s.rows.length > 3 ? 70 : 0);
  return shellHeaderHeight({ title: s.title, subtitle: s.subtitle, editable: true, right: 202 }, width) + (m ? 36 : 32) + 24 + body - SKELETON_HEADING;
}

export interface SupportersFit {
  title: string;
  subtitle: string;
  /** The tab it opens on, its first page: each row's comment (null: "Voted"). */
  comments: (string | null)[];
  hasMore: boolean;
}

const COMMENT_FONT: FitFont = { face: "dm", weight: 400, size: 15 };

/** Supporters' body box: the header, the tabs, up to six rows (the name line, then the quoted comment
 *  or "Voted") and the Show more pill. */
export function supportersBody(s: SupportersFit, width: FitWidth): number {
  const rows = s.comments.slice(0, 6).map((c, i) => {
    const comment = c?.trim();
    return (i === 0 ? 28 : 41) + 28 + (comment ? lineCount(`“${comment}”`, COLUMN[width] - 56, COMMENT_FONT) * 24.375 : 20);
  });
  return shellHeaderHeight({ title: s.title, subtitle: s.subtitle, editable: true }, width) + 60 + sum(rows) + (s.hasMore ? 70 : 0) - SKELETON_HEADING;
}

/** Deep dive's body box: no header, one card of links (16 px, a bullet each, 24 px lines). */
export function deepDiveBody(links: string[], width: FitWidth): number {
  const m = width === "m";
  const text = COLUMN[width] - 50;
  const font: FitFont = { face: "author", weight: 500, size: 16 };
  const items = links.map((l) => lineCount(`•  ${l}`, text, font) * 24);
  return 2 + 48 + 38 + 16 + sum(items) + Math.max(0, items.length - 1) * 8 - SKELETON_HEADING;
}

/** The vote card's supporters list (`VoteCardSupporters`): its header, up to three 40 px rows, "See all". */
export function voteRowsHeight(rows: number): number {
  const n = Math.min(3, rows);
  return n === 0 ? 0 : 105 + n * 40 + (n - 1) * 14;
}

/** Related's body: its two lists (a carousel each) under their headings (`RelatedList`'s h2: 22 px
 *  on a phone, 28 px from 640 px, 1.15 lines), which wrap at the column. */
export function relatedBody(lists: string[], width: FitWidth): number {
  const m = width === "m";
  const size = m ? 22 : 28;
  const font: FitFont = { face: "author", weight: 550, size, tracking: -0.015 * size };
  const blocks = lists.map((heading) => (m ? 293.2 : 305.2) + lineCount(heading, COLUMN[width], font) * size * 1.15);
  return sum(blocks) + Math.max(0, blocks.length - 1) * 48;
}

/** The reference nomination's Hub title (the skeleton's default height is measured with it). */
const REFERENCE_HUB_TITLE = "Help get Michael Saylor on The Joe Rogan Experience";

/** The Champion Hub's header (`ChampionHubSection`): "Champion Hub", the title (20 px on a phone,
 *  24 px at 1440), the standing line, and the progress dots beside them when everything fits on one
 *  row, else under them. */
export function hubHeader(title: string, width: FitWidth): number {
  const m = width === "m";
  const inner = COLUMN[width] - 2 - (m ? 28 : 48);
  const size = m ? 20 : 24;
  const font: FitFont = { face: "author", weight: 600, size, tracking: -0.015 * size };
  const block = (lines: number) => 16 + 4 + lines * size * 1.25 + 4 + 20;
  if (textWidth(title, font) + 24 + 188 <= inner) return block(1);
  return block(lineCount(title, inner, font)) + 10 + 16;
}

/** The Champion Hub section: its header, the vote meter (when there is a next milestone), the share
 *  row, and one 64 px tile per act (one column on a phone, two from 640 px). */
export function hubHeight(tiles: number, milestone: boolean, width: FitWidth, title = REFERENCE_HUB_TITLE): number {
  const rows = width === "m" ? tiles : Math.ceil(tiles / 2);
  const base = (width === "m" ? 762.1 - (6 * 64.4 + 5 * 8) : 477 - (3 * 64.4 + 2 * 8)) - hubHeader(REFERENCE_HUB_TITLE, width === "m" ? "m" : "d");
  return base + hubHeader(title, width) + rows * 64.4 + Math.max(0, rows - 1) * 8 - (milestone ? 0 : 47.5);
}

/** The reference nomination's body boxes (the skeleton's defaults), at a phone and at 1440. Deep
 *  dive's is one one-line link (its slot is hidden by default). */
export const BODY_DEFAULTS = {
  catalysts: { m: 387, d: 1140 },
  shape: { m: 514, d: 339 },
  supporters: { m: 461, d: 334 },
  related: { m: 736, d: 723 },
  context: { m: 544, d: 405 },
  voices: { m: 781, d: 721 },
  deep_dive: { m: 66, d: 42 },
} as const;

/** The short key a body's variables use (`--sk-<key>-m`, `--sk-<key>-d`, `--sk-<key>-i`). */
export const BODY_KEY = { catalysts: "ca", shape: "sh", supporters: "su", related: "re", context: "cx", voices: "vo", deep_dive: "dd" } as const;

/** Pledges on a phone, against the reference: the subtitle's lines (it names the cause), the cause's
 *  name lines, and whether the backers' faces push their count under them (six or more). From 640 px
 *  every part keeps one height. */
export function pledgesPhoneDelta({ subtitle, causeName, backers }: { subtitle: string; causeName: string; backers: number }): number {
  return (wrappedLines(subtitle, 46) - 3) * 22.8 + (wrappedLines(causeName, 28) - 2) * 18.8 + (backers >= 6 ? 0 : -30.4);
}

export interface NominationFitContent {
  /** Sections that render nothing for want of data. */
  empty: NominationSectionId[];
  /** Deep dive renders (the list skeleton hides it by default: the rich pages have none). */
  deepDive: boolean;
  catalysts: NominationCatalyst[];
  catalystsTotal: number;
  shape: ShapeFit;
  supporters: SupportersFit;
  relatedLists: string[];
  context: ContextFit;
  /** Null when the section renders nothing. */
  voices: VoicesFit | null;
  /** Deep dive's link texts (empty: it renders nothing). */
  deepDiveLinks: string[];
  /** Public supporters the vote card lists (it shows three). */
  voteRows: number;
  /** The stats card's vote counts under Topics / Questions (ten or more votes). */
  statsSub: boolean;
  /** Pledges' public backers, when the section lists them (its "Latest pledges" shows three). */
  pledgesLatest: number | null;
  /** Pledges' phone delta (`pledgesPhoneDelta`), when the section shows. */
  pledgesPhone: number | null;
  /** The hero's "to discuss" chip and "Championed by" row. */
  discuss: boolean;
  championed: boolean;
}

export function contentFitVars(c: NominationFitContent): SkeletonFitVars {
  const vars: SkeletonFitVars = {};
  for (const id of c.empty) vars[`--sk-d-${id}`] = "none";
  if (c.deepDive) vars["--sk-d-deep_dive"] = "block";
  const bodies: Record<keyof typeof BODY_DEFAULTS, (w: FitWidth) => number> = {
    catalysts: (w) => catalystsBody(c.catalysts, c.catalystsTotal, w),
    shape: (w) => shapeBody(c.shape, w),
    supporters: (w) => supportersBody(c.supporters, w),
    related: (w) => relatedBody(c.relatedLists, w),
    context: (w) => contextBody(c.context, w),
    voices: (w) => (c.voices ? voicesBody(c.voices, w) : 0),
    deep_dive: (w) => deepDiveBody(c.deepDiveLinks, w),
  };
  for (const id of Object.keys(bodies) as (keyof typeof BODY_DEFAULTS)[]) {
    if (c.empty.includes(id) || (id === "voices" && !c.voices) || (id === "deep_dive" && !c.deepDive)) continue;
    for (const w of ["m", "d"] as const) {
      const value = Math.round(bodies[id](w));
      if (value !== BODY_DEFAULTS[id][w]) vars[`--sk-${BODY_KEY[id]}-${w}`] = px(value);
    }
    // Signed in at 1440 the column is narrower: only where that changes the body.
    const signedIn = Math.round(bodies[id]("i"));
    if (signedIn !== Math.round(bodies[id]("d"))) vars[`--sk-${BODY_KEY[id]}-i`] = px(signedIn);
  }
  if (c.pledgesPhone !== null && Math.round(c.pledgesPhone) !== 0) vars["--sk-pl-m"] = px(c.pledgesPhone);
  if (c.discuss) vars["--sk-d-disc"] = "flex";
  if (!c.championed) vars["--sk-d-champ"] = "none";
  const rows = Math.min(3, c.voteRows);
  if (rows === 0) vars["--sk-d-vr"] = "none";
  else if (rows !== 3) vars["--sk-vr"] = px(voteRowsHeight(rows));
  if (c.statsSub) vars["--sk-d-psub"] = "block";
  // Pledges at every width: 38 px a "Latest pledges" row under the reference's three.
  if (c.pledgesLatest !== null && c.pledgesLatest < 3) vars["--sk-pl-r"] = px((c.pledgesLatest - 3) * 38);
  return vars;
}
