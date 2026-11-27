import type { BlogPost } from "@/interfaces/blog";
import { stripTitleEmphasis } from "@/utils/blogTitle";
import { renderableImage } from "@/lib/images/renderable";
import type { SkeletonFitVars } from "@/app/_shared/lib/skeletonFit";
import { lineCount, textWidth, type FitFont } from "@/app/_shared/lib/textFit";
import { demoteH1s, extractToc, textOf } from "./content";

/**
 * THE POST'S OWN SKELETON FIT — the values the shared skeleton fit (`app/_shared/lib/skeletonFit.ts`,
 * the mechanism and why) writes for a blog post: the hero's height and its title / deck lines, the
 * body's height estimated from `content_html` block by block, whether the ToC column shows, and
 * "Keep reading"'s height and cards. One hole writes it (`_components/regions.tsx`), from the cached
 * gate and related reads, keyed by the slug.
 *
 * Heights are px at a 390 px phone (`m`) and at 1440 px (`d`, the 680 px text column). Text lines
 * are counted with `textFit` at each box's real width; the per-width constants are measured on the
 * demo posts (docs/routes/blog.md, "Skeleton fit"). Images carry no size (the editor's allow-list
 * keeps `src` and `alt` only), so an image without `width` / `height` is sized at 16:9, an estimate.
 */

/** The page root the fit's rule targets (`page.tsx`), once its `<style>` is in place (`fitRoot`, the shared fit). */
export const BLOG_FIT_ROOT = "[data-blog-post]";
/** The fit hole's `<style id>`. */
export const BLOG_FIT_ID = "fb";

export type FitWidth = "m" | "d";
const WIDTHS: FitWidth[] = ["m", "d"];

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const px = (value: number) => `${Math.round(value)}px`;

/** The hero container's inner width (`max-w-[1100px] px-4 sm:px-6 lg:px-8`) and the text column. */
const HERO_INNER: Record<FitWidth, number> = { m: 358, d: 1036 };
const PROSE: Record<FitWidth, number> = { m: 358, d: 680 };

// ─── Hero ───────────────────────────────────────────────────────────────────

/** The title (`clamp(40px, 6vw, 72px)`, Author 600, -0.03em, 1.02 lines, `max-w-[20ch]`). */
function titleFont(w: FitWidth): FitFont {
  const size = w === "m" ? 40 : 72;
  return { face: "author", weight: 600, size, tracking: -0.03 * size };
}
/** The deck (Author 400, 20 px on a phone and 22 px from 640, 1.5 lines, `max-w-[60ch]`). */
const deckFont = (w: FitWidth): FitFont => ({ face: "author", weight: 400, size: w === "m" ? 20 : 22 });
/** A box `n` ch wide in `font` (the width of its "0"), capped at the container. */
const chBox = (n: number, font: FitFont, w: FitWidth) => Math.min(HERO_INNER[w], n * textWidth("0", { ...font, tracking: 0 }));

export function titleLines(title: string, w: FitWidth): number {
  const font = titleFont(w);
  return lineCount(stripTitleEmphasis(title), chBox(20, font, w), font);
}

export function deckLines(description: string | null, w: FitWidth): number {
  const deck = (description ?? "").trim();
  return deck ? lineCount(deck, chBox(60, deckFont(w), w), deckFont(w)) : 0;
}

const PILL_FONT: FitFont = { face: "sans", weight: 600, size: 11, tracking: 1.1 };
/** The pills row (category, first tag, read time; `flex-wrap gap-2.5`): its rows. */
function pillRows(post: BlogPost, w: FitWidth, readTime: number): number {
  const widths: number[] = [];
  if (post.category) widths.push(textWidth(post.category.name.toUpperCase(), PILL_FONT) + 24);
  const tag = post.tags?.[0];
  if (tag) widths.push(textWidth(tag.name.toUpperCase(), PILL_FONT) + 26);
  widths.push(10 + textWidth(`${readTime} MIN READ`, { ...PILL_FONT, weight: 500 }));
  let rows = 1;
  let used = 0;
  for (const width of widths) {
    if (used && used + 10 + width > HERO_INNER[w]) {
      rows += 1;
      used = width;
    } else used = used ? used + 10 + width : width;
  }
  return rows;
}

/** The draft banner (`py-3`, a 2 px rule, the pill beside its sentence, 14 px / 20 px lines). */
export const DRAFT_NOTE = "This post is not published yet. Only people with the link can see it.";
function draftHeight(w: FitWidth): number {
  const pill = textWidth("DRAFT", { face: "sans", weight: 700, size: 12, tracking: 0.6 }) + 20;
  const width = Math.min(1100, w === "m" ? 390 : 1440) - 48 - pill - 8;
  return 26 + Math.max(20, lineCount(DRAFT_NOTE, width, { face: "sans", weight: 500, size: 14 }) * 20);
}

/** The cover (`aspect-[2.5/1] min-h-[300px]`). Its `mb-12 sm:mb-20` collapses out of the hero's box, so
 *  the skeleton carries it as its own margin (`--sk-cv`), not in the height. */
const coverHeight = (w: FitWidth) => Math.max(300, HERO_INNER[w] / 2.5);

/** What the hero holds besides its variable parts: paddings, the crumb, one row of pills, the byline. */
export const HERO_BASE: Record<FitWidth, number> = { m: 322.2, d: 350.7 };
const TITLE_LINE: Record<FitWidth, number> = { m: 40.8, d: 73.44 };
const DECK_LINE: Record<FitWidth, number> = { m: 30, d: 33 };
const PILL_ROW = 30.5;

export interface HeroFit {
  title: number;
  deck: number;
  height: number;
}

export function heroFit(post: BlogPost, w: FitWidth, readTime: number): HeroFit {
  const title = titleLines(post.title, w);
  const deck = deckLines(post.description, w);
  let height = HERO_BASE[w] + title * TITLE_LINE[w] + (pillRows(post, w, readTime) - 1) * (PILL_ROW + 10);
  if (deck) height += deck * DECK_LINE[w] + 48;
  if (post.status === "draft") height += draftHeight(w);
  if (renderableImage(post.cover_image_url, "show")) height += coverHeight(w);
  return { title, deck, height };
}

/** The reference post's hero (the skeleton's defaults, staging 2026-10-10). */
export const HERO_DEFAULTS = { m: 594, d: 645, titleM: 3, titleD: 2, deckM: 4, deckD: 2 } as const;

// ─── Body: the stored HTML, block by block ─────────────────────────────────

interface El {
  tag: string;
  attrs: string;
  classes: string[];
  children: (El | string)[];
}

const VOID = new Set(["br", "hr", "img", "wbr", "source", "input"]);
const BLOCK = new Set(["p", "div", "section", "aside", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "hr", "img", "details", "summary", "figure", "figcaption", "pre", "table", "tr"]);

/** The fragment as a tree (tolerant: a stray close tag closes up to its opener or is dropped). */
export function parseFragment(html: string): El {
  const root: El = { tag: "#root", attrs: "", classes: [], children: [] };
  const stack: El[] = [root];
  const token = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>|([^<]+)|</g;
  for (const m of Array.from(html.matchAll(token))) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined || m[0] === "<") top.children.push(m[4] ?? "<");
    else if (m[2]) {
      const tag = m[2].toLowerCase();
      if (m[1]) {
        const at = stack.map((e) => e.tag).lastIndexOf(tag);
        if (at > 0) stack.length = at;
      } else {
        const cls = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[3]);
        const el: El = { tag, attrs: m[3], classes: (cls?.[1] ?? cls?.[2] ?? "").split(/\s+/).filter(Boolean), children: [] };
        top.children.push(el);
        if (!VOID.has(tag) && !m[3].trim().endsWith("/")) stack.push(el);
      }
    }
  }
  return root;
}

const has = (el: El, cls: string) => el.classes.includes(cls);
const isBlock = (c: El | string): c is El =>
  typeof c !== "string" && (BLOCK.has(c.tag) || has(c, "bluf-label") || has(c, "num") || has(c, "pull-quote-cite"));

/** The text of inline content, as `textContent` with `<br>` as a line break and spaces collapsed. */
function inlineText(nodes: (El | string)[]): string {
  const raw = nodes.map((n) => (typeof n === "string" ? textOf(n) : n.tag === "br" ? "\n" : inlineText(n.children))).join("");
  return raw.replace(/[ \t\r\f\v]*\n[ \t\r\f\v]*/g, "\n").replace(/[ \t\r\f\v]+/g, " ");
}

interface Ctx {
  w: FitWidth;
  width: number;
  font: FitFont;
  /** Line height as a factor of the font size (CSS inherits it as one). */
  lh: number;
  upper?: boolean;
}

interface Box {
  mt: number;
  h: number;
  mb: number;
}

/** Siblings stacked with their vertical margins collapsed (the largest positive plus the most negative). */
function stack(boxes: Box[]): Box {
  if (boxes.length === 0) return { mt: 0, h: 0, mb: 0 };
  let h = boxes[0].h;
  for (let i = 1; i < boxes.length; i++) {
    const a = boxes[i - 1].mb;
    const b = boxes[i].mt;
    h += Math.max(a, b, 0) + Math.min(a, b, 0) + boxes[i].h;
  }
  return { mt: boxes[0].mt, h, mb: boxes[boxes.length - 1].mb };
}

/** A box with padding or a border: its children's outer margins stay inside it. */
const contain = (b: Box) => b.mt + b.h + b.mb;

/** Lines of `text`; the first `indentLines` are `indent` px narrower (the drop cap's float). */
function wrapLines(text: string, ctx: Ctx, indent = 0, indentLines = 0): number {
  const font = ctx.font;
  const shown = ctx.upper ? text.toUpperCase() : text;
  if (!indent) return lineCount(shown.trim(), ctx.width, font);
  const space = textWidth(" ", font);
  let lines = 1;
  let used = 0;
  for (const word of shown.trim().split(/[ \t]+/).filter(Boolean)) {
    const width = ctx.width - (lines <= indentLines ? indent : 0);
    const w = textWidth(word, font);
    if (used > 0 && used + space + w > width) {
      lines += 1;
      used = w;
    } else used = used > 0 ? used + space + w : w;
  }
  return lines;
}

/** Inline content's height in `ctx`; nothing when it is only whitespace. */
function inlineBox(nodes: (El | string)[], ctx: Ctx, dropCap = false): Box {
  const text = inlineText(nodes).trim();
  if (!text) return { mt: 0, h: 0, mb: 0 };
  const line = ctx.font.size * ctx.lh;
  if (!dropCap) return { mt: 0, h: wrapLines(text, ctx) * line, mb: 0 };
  // `::first-letter`: 72 px Author 600, floated, 10 px to its right, 6 px down, 0.85 lines tall.
  const letter = Array.from(text)[0];
  const indent = textWidth(letter, { face: "author", weight: 600, size: 72 }) + 10;
  const indentLines = Math.ceil((6 + 72 * DROP_CAP_LINE) / line);
  const lines = wrapLines(text.slice(letter.length), ctx, indent, indentLines);
  return { mt: 0, h: Math.max(lines * line, 0), mb: 0 };
}
/** The drop cap's line height (`line-height: 0.85`). */
const DROP_CAP_LINE = 0.85;

/** A block container's children: block children in flow, inline runs between them as anonymous blocks. */
function flow(children: (El | string)[], ctx: Ctx, parent: El): Box {
  if (!children.some(isBlock)) return inlineBox(children, ctx);
  const boxes: Box[] = [];
  let run: (El | string)[] = [];
  const flush = () => {
    const b = inlineBox(run, ctx);
    if (b.h) boxes.push(b);
    run = [];
  };
  const elements = children.filter((c): c is El => typeof c !== "string");
  let prev: El | null = null;
  for (const child of children) {
    if (!isBlock(child)) {
      run.push(child);
      continue;
    }
    flush();
    const sameTypeBefore = elements.slice(0, elements.indexOf(child)).some((e) => e.tag === child.tag);
    const isLast = elements[elements.length - 1] === child;
    boxes.push(block(child, ctx, { parent, prev, firstOfType: !sameTypeBefore, last: isLast }));
    prev = child;
  }
  flush();
  return stack(boxes);
}

interface Place {
  parent: El;
  prev: El | null;
  firstOfType: boolean;
  last: boolean;
}

const sans = (size: number, weight = 400, tracking = 0): FitFont => ({ face: "sans", weight, size, tracking });
const author = (size: number, weight = 400, tracking = 0): FitFont => ({ face: "author", weight, size, tracking });

/** One block of the prose (`styles/blog-prose.css`): its margins and border-box height. */
function block(el: El, ctx: Ctx, place: Place): Box {
  const m = ctx.w === "m";
  const at = (font: FitFont, lh: number, width = ctx.width, upper = false): Ctx => ({ w: ctx.w, width, font, lh, upper });
  switch (el.tag) {
    case "p": {
      const inBluf = has(place.parent, "bluf");
      const inAnswer = has(place.parent, "faq-answer");
      const lead = place.firstOfType && !inBluf && !inAnswer;
      const inner = lead ? at({ ...ctx.font, size: 21 }, 1.55) : ctx;
      const dropCap = lead && place.parent.tag === "#root" && !(place.prev && has(place.prev, "bluf"));
      const body = dropCap ? inlineBox(el.children, inner, true) : flow(el.children, inner, el);
      const mb = inBluf ? 0 : inAnswer ? (place.last ? 0 : 12) : 22;
      return { mt: body.mt, h: body.h, mb: Math.max(mb, body.mb) };
    }
    case "h1":
    case "h2": {
      const size = m ? 28 : 36;
      const inner = at(author(size, 600, -0.025 * size), 1.15);
      const num = el.children.find((c): c is El => typeof c !== "string" && has(c, "num"));
      const rest = el.children.filter((c) => c !== num);
      const eyebrow = num ? 13 * 1.15 + 12 : 0;
      return { mt: 64, h: eyebrow + inlineBox(rest, inner).h, mb: 20 };
    }
    case "h3": {
      const size = m ? 20 : 24;
      return { mt: 40, h: inlineBox(el.children, at(author(size, 600, -0.015 * size), 1.25)).h, mb: 14 };
    }
    case "h4":
    case "h5":
    case "h6":
      return { mt: 32, h: inlineBox(el.children, at(author(18, 600), 1.3)).h, mb: 10 };
    case "ul":
    case "ol": {
      const body = flow(el.children, { ...ctx, width: ctx.width - 1.25 * ctx.font.size }, el);
      return { mt: body.mt, h: body.h, mb: Math.max(22, body.mb) };
    }
    case "li": {
      const body = flow(el.children, ctx, el);
      return { mt: body.mt, h: body.h, mb: Math.max(8, body.mb) };
    }
    case "hr":
      return has(el, "section-rule") ? { mt: 56, h: 1, mb: 56 } : { mt: 48, h: 1, mb: 48 };
    case "img": {
      const w = Number(/\bwidth\s*=\s*["']?(\d+)/i.exec(el.attrs)?.[1]);
      const h = Number(/\bheight\s*=\s*["']?(\d+)/i.exec(el.attrs)?.[1]);
      const ratio = w > 0 && h > 0 ? h / w : 9 / 16;
      return { mt: 32, h: ctx.width * ratio, mb: 32 };
    }
    case "figcaption":
      return { mt: -16, h: inlineBox(el.children, at(sans(13), 1.65)).h, mb: 32 };
    case "pre": {
      const lines = inlineText(el.children).replace(/\n$/, "").split("\n").length;
      return { mt: 24, h: 38 + lines * 14 * 1.55, mb: 24 };
    }
    case "blockquote": {
      if (!has(el, "pull-quote")) return flow(el.children, ctx, el);
      const size = m ? 22 : 26;
      const body = flow(el.children, at(author(size, 400, -0.01 * size), 1.4, ctx.width - 35), el);
      return { mt: Math.max(48, body.mt), h: body.h, mb: Math.max(48, body.mb) };
    }
    case "cite":
      return { mt: 16, h: inlineBox(el.children, at(sans(13, 500, 0.26), 1.4)).h, mb: 0 };
    case "details":
      return details(el, ctx, place);
    case "summary":
      return { mt: 0, h: inlineBox(el.children, ctx).h, mb: 0 };
    case "span":
      if (has(el, "bluf-label")) return { mt: 0, h: inlineBox(el.children, at(sans(11, 600, 1.65), ctx.lh, ctx.width, true)).h, mb: 10 };
      return inlineBox(el.children, ctx);
    default:
      return div(el, ctx);
  }
}

function div(el: El, ctx: Ctx): Box {
  const m = ctx.w === "m";
  const at = (font: FitFont, lh: number, width = ctx.width, upper = false): Ctx => ({ w: ctx.w, width, font, lh, upper });
  if (has(el, "bluf")) {
    const body = flow(el.children, at({ ...ctx.font, size: 19 }, 1.55, ctx.width - 67), el);
    return { mt: 0, h: 56 + contain(body), mb: 56 };
  }
  if (has(el, "proof-callout")) return { mt: 56, h: 64 + contain(flow(el.children, { ...ctx, width: ctx.width - 64 }, el)), mb: 56 };
  if (has(el, "proof-label")) return { mt: 0, h: inlineBox(el.children, at(sans(11, 600, 2.2), 1.65, ctx.width, true)).h, mb: 16 };
  if (has(el, "proof-headline")) return { mt: 0, h: inlineBox(el.children, at(author(28, 600, -0.56), 1.2)).h, mb: 24 };
  if (has(el, "proof-stats")) return proofStats(el, ctx);
  if (has(el, "stat-num")) return { mt: 0, h: inlineBox(el.children, at(author(40, 700, -1.2), 1)).h, mb: 0 };
  if (has(el, "stat-label")) return { mt: 6, h: inlineBox(el.children, at(sans(12, 400, 0.96), 1.65, ctx.width, true)).h, mb: 0 };
  if (has(el, "compare-table")) return { mt: 40, h: 2 + compareRows(el, m, ctx.width - 2), mb: 40 };
  if (has(el, "faq-list")) {
    const body = flow(el.children, ctx, el);
    return { mt: Math.max(32, body.mt), h: body.h, mb: body.mb };
  }
  if (has(el, "faq-answer")) {
    const body = flow(el.children, at({ ...ctx.font, size: 17 }, 1.6), el);
    return { mt: 16, h: body.h, mb: 0 };
  }
  return flow(el.children, ctx, el);
}

const childEls = (el: El) => el.children.filter((c): c is El => typeof c !== "string");

/** `.proof-stats`: a 24 px top pad and rule, three columns 32 px apart (one, 20 px apart, on a phone). */
function proofStats(el: El, ctx: Ctx): Box {
  const m = ctx.w === "m";
  const cols = m ? 1 : 3;
  const gap = m ? 20 : 32;
  const width = (ctx.width - (cols - 1) * gap) / cols;
  const items = childEls(el).map((c) => contain(flow(c.children, { ...ctx, width }, c)));
  const rows: number[] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(Math.max(...items.slice(i, i + cols)));
  return { mt: 0, h: 25 + sum(rows) + Math.max(0, rows.length - 1) * gap, mb: 24 };
}

/** `.compare-table`'s rows: a `1.4fr 1fr 1fr 1fr` grid (600 px wide at least on a phone, scrolled), the
 *  tallest cell per row plus its padding, a 1 px rule under each but the last. */
function compareRows(el: El, m: boolean, width: number): number {
  const rows = childEls(el).filter((r) => has(r, "compare-row"));
  const rowWidth = m ? Math.max(600, width) : width;
  return sum(
    rows.map((row, i) => {
      const cells = childEls(row);
      const fr = cells.map((_, j) => (j === 0 ? 1.4 : 1));
      const header = has(row, "header");
      const font = header ? sans(12, 600, 0.96) : sans(14);
      const line = font.size * 1.65;
      const tallest = Math.max(
        line,
        ...cells.map((cell, j) => {
          const text = inlineText(cell.children).trim();
          const inner = (rowWidth * fr[j]) / sum(fr) - (m ? 28 : 32) - (j < cells.length - 1 ? 1 : 0);
          const cellFont = has(cell, "label") || has(cell, "dlogos") ? { ...font, weight: header ? 600 : has(cell, "label") ? 600 : 500 } : font;
          return text ? lineCount(header ? text.toUpperCase() : text, inner, cellFont) * line : line;
        }),
      );
      return tallest + (m ? 24 : 28) + (i < rows.length - 1 ? 1 : 0);
    }),
  );
}

/** A `<details>`: its summary (and, open, its answer); in `.faq-list`, 24 px pads and the rules. */
function details(el: El, ctx: Ctx, place: Place): Box {
  const summary = childEls(el).find((c) => c.tag === "summary");
  const open = /\bopen\b/i.test(el.attrs);
  if (!has(el, "faq-item")) return { mt: 0, h: summary ? inlineBox(summary.children, ctx).h : ctx.font.size * ctx.lh, mb: 0 };
  // The summary: 20 px Author 600 beside the 28 px "+" (16 px gap).
  const plus = textWidth("+", { face: "sans", weight: 300, size: 28 });
  const title = summary ? inlineBox(summary.children, { ...ctx, width: ctx.width - 16 - plus, font: author(20, 600, -0.2) }).h : 0;
  let h = Math.max(title, 28);
  if (open) for (const c of childEls(el).filter((c) => c !== summary)) h += contain(block(c, ctx, { parent: el, prev: summary ?? null, firstOfType: true, last: true }));
  const first = place.parent.children.find((c) => typeof c !== "string") === el;
  return { mt: 0, h: 48 + h + 1 + (first ? 1 : 0), mb: 0 };
}

/** The prose's own height (`.blog-prose`'s box) and the margins its first and last blocks push out. */
export function proseBox(html: string, w: FitWidth): Box {
  const ctx: Ctx = { w, width: PROSE[w], font: author(w === "m" ? 18 : 19), lh: 1.65 };
  return flow(parseFragment(demoteH1s(html)).children, ctx, parseFragment(""));
}

/** The article's height after the prose: the CTA card (its 80 px margins) and the author bio. */
export const BODY_TAIL: Record<FitWidth, number> = { m: 693.6, d: 623.4 };
/** The "no content yet" line (Author italic, 16 px / 24 px). */
const NO_CONTENT = 24;

/** The ToC (`BlogToc`): its heading block, then a 13 px / 1.4 line link per heading (`mb-3`), 180 px of text. */
function tocHeight(items: { text: string }[]): number {
  return 16.5 + 12 + 1 + 16 + sum(items.map((i) => lineCount(i.text, 180 - 14, sans(13)) * 13 * 1.4 + 12));
}

/** The body's text column (`BodyRegion` minus its `pb-20`): the article (prose, CTA, bio), or the ToC
 *  beside it from md when that is taller. */
export function bodyHeight(html: string | null, w: FitWidth): number {
  if (!html) return NO_CONTENT + BODY_TAIL[w];
  const prose = proseBox(html, w);
  const article = prose.mt + prose.h + Math.max(prose.mb, 80) - 80 + BODY_TAIL[w];
  const toc = extractToc(demoteH1s(html));
  return Math.max(article, w === "d" && toc.length >= 3 ? tocHeight(toc) : 0);
}

/** The reference post's text column (the skeleton's defaults, staging 2026-10-10). */
export const BODY_DEFAULTS = { m: 10292, d: 7935 } as const;

// ─── Keep reading ───────────────────────────────────────────────────────────

/** What a "Keep reading" card's height reads (a `BlogPostSummary` fits). */
export type FitCard = { title: string; description: string | null; category?: { name: string } | null };

/** A card's column (`gap-x-8`; one column under 768, three from 1024). */
const CARD_WIDTH: Record<FitWidth, number> = { m: 358, d: (1036 - 64) / 3 };
/** The section without its cards: its pads, the rule, the eyebrow and the heading with their margins. */
export const RELATED_BASE: Record<FitWidth, number> = { m: 64 * 2 + 1 + 18 + 20 + 42 + 40, d: 80 * 2 + 1 + 18 + 20 + 54 + 40 };

/** One card (`BlogPostCard`): the 16:10 art, `pt-5`, the eyebrow, the title and description (two lines
 *  at most), the 32 px author row. */
export function cardHeight(post: FitCard, w: FitWidth): number {
  const width = CARD_WIDTH[w];
  const title = Math.min(2, lineCount(stripTitleEmphasis(post.title), width, author(22, 600, -0.33))) * 26.4 + 8;
  const description = post.description ? Math.min(2, lineCount(post.description, width, author(14))) * 22.75 + 16 : 0;
  const eyebrow = post.category ? 16.5 + 8 : 0;
  return width / 1.6 + 20 + eyebrow + title + description + 32;
}

export function relatedHeight(posts: FitCard[], w: FitWidth): number {
  const cards = posts.slice(0, 3).map((p) => cardHeight(p, w));
  if (cards.length === 0) return 0;
  const rows = w === "m" ? cards : [Math.max(...cards)];
  return RELATED_BASE[w] + sum(rows) + (rows.length - 1) * 48;
}

/** The reference post's "Keep reading" (three cards, the skeleton's default). */
export const RELATED_DEFAULTS = { m: 1486, d: 670 } as const;

// ─── The fit ────────────────────────────────────────────────────────────────

/**
 * The post's variables: hero (`--sk-bh-*` height, `--sk-tt-*` title and `--sk-dk-*` deck lines,
 * `--sk-d-dr` draft banner, `--sk-d-cv` cover and `--sk-cv` its margin below the hero), body (`--sk-bb-*`, `--sk-d-toc`) and "Keep reading"
 * (`--sk-kr-*`, `--sk-d-kr`, `--sk-d-k2` / `--sk-d-k3` its second and third cards). Only what differs
 * from the skeleton's defaults.
 */
export function blogFitVars(post: BlogPost, related: FitCard[], readTime: number): SkeletonFitVars {
  const vars: SkeletonFitVars = {};
  for (const w of WIDTHS) {
    const hero = heroFit(post, w, readTime);
    if (Math.round(hero.height) !== HERO_DEFAULTS[w]) vars[`--sk-bh-${w}`] = px(hero.height);
    const titleDefault = w === "m" ? HERO_DEFAULTS.titleM : HERO_DEFAULTS.titleD;
    if (hero.title !== titleDefault) vars[`--sk-tt-${w}`] = hero.title;
    const deckDefault = w === "m" ? HERO_DEFAULTS.deckM : HERO_DEFAULTS.deckD;
    if (hero.deck !== deckDefault) vars[`--sk-dk-${w}`] = hero.deck;
    const body = Math.round(bodyHeight(post.content_html, w));
    if (body !== BODY_DEFAULTS[w]) vars[`--sk-bb-${w}`] = px(body);
  }
  if (post.status === "draft") vars["--sk-d-dr"] = "block";
  if (renderableImage(post.cover_image_url, "show")) {
    vars["--sk-d-cv"] = "block";
    vars["--sk-cv"] = 1;
  }
  if (!post.content_html || extractToc(demoteH1s(post.content_html)).length < 3) vars["--sk-d-toc"] = "none";

  const cards = Math.min(3, related.length);
  if (cards === 0) vars["--sk-d-kr"] = "none";
  else {
    for (const w of WIDTHS) {
      const height = Math.round(relatedHeight(related, w));
      if (height !== RELATED_DEFAULTS[w]) vars[`--sk-kr-${w}`] = px(height);
    }
    if (cards < 3) vars["--sk-d-k3"] = "none";
    if (cards < 2) vars["--sk-d-k2"] = "none";
  }
  return vars;
}
