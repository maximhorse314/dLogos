/**
 * Canvas Share candidates — text layout, pure.
 *
 * Every function takes a `Measure` so the layout can be pinned in jest with a
 * fake measure (no canvas in jsdom); the draws pass `ctx.measureText` bound to
 * the right font. Widths are numbers in canvas pixels.
 */

import type { CopySegment, SegmentTone } from "./copy";

export interface FontSpec {
  size: number;
  weight: number;
}

/** Width of `text` set in `font`. */
export type Measure = (text: string, font: FontSpec) => number;

export interface RichToken {
  text: string;
  tone: SegmentTone;
  /** x offset from the line's left edge */
  x: number;
  width: number;
}

export interface RichLine {
  tokens: RichToken[];
  width: number;
}

export interface WrapResult {
  lines: RichLine[];
  /** True when the copy did not fit in `maxLines` and the last line was ellipsized. */
  truncated: boolean;
}

const ELLIPSIS = "…";

/**
 * Word-wrap tone-carrying segments into at most `maxLines` lines of `maxWidth`.
 * A word never splits; a single word wider than the line still lands on its own
 * line (and the caller's `fitFontSize` is what stops that happening). Over the
 * limit, the last line is cut back until an ellipsis fits.
 */
export function wrapSegments(
  segments: CopySegment[],
  measure: Measure,
  opts: { maxWidth: number; maxLines: number; font: FontSpec },
): WrapResult {
  const { maxWidth, maxLines, font } = opts;
  const spaceW = measure(" ", font);

  // Explode into words that remember their tone. Leading/trailing spaces in a
  // segment mark word boundaries; a segment like " on " yields one word "on".
  const words: Array<{ text: string; tone: SegmentTone; glueBefore: boolean }> = [];
  // Whitespace carries ACROSS segments ("Get " then "Michael"), so the flag
  // lives outside the segment loop.
  let pendingSpace = false;
  for (const seg of segments) {
    // ASCII whitespace only: a deliberate NBSP inside a segment is a bond, not
    // a break (a count and its unit).
    const parts = seg.text.split(/([ \t\r\n]+)/);
    for (const part of parts) {
      if (part === "") continue;
      if (/^[ \t\r\n]+$/.test(part)) {
        pendingSpace = true;
        continue;
      }
      const prev = words[words.length - 1];
      // Glue when no whitespace separated this from the previous word (e.g. a
      // trailing "?" or "." segment after a name).
      const glueBefore = !!prev && !pendingSpace;
      words.push({ text: part, tone: seg.tone, glueBefore });
      pendingSpace = false;
    }
  }

  const lines: RichLine[] = [];
  let cur: RichToken[] = [];
  let curX = 0;
  let truncated = false;

  const flush = () => {
    lines.push({ tokens: cur, width: cur.length ? cur[cur.length - 1].x + cur[cur.length - 1].width : 0 });
    cur = [];
    curX = 0;
  };

  for (const w of words) {
    let text = w.text;
    let width = measure(text, font);
    const gap = cur.length === 0 ? 0 : w.glueBefore ? 0 : spaceW;
    if (cur.length > 0 && curX + gap + width > maxWidth && !w.glueBefore) {
      flush();
    }
    // A single word wider than the line cannot wrap: cut it with an ellipsis
    // rather than paint past the edge (a 40-character handle, say).
    if (cur.length === 0 && width > maxWidth) {
      text = ellipsize(text, measure, font, maxWidth);
      width = measure(text, font);
      truncated = true;
    }
    const x = cur.length === 0 ? 0 : curX + gap;
    cur.push({ text, tone: w.tone, x, width });
    curX = x + width;
  }
  if (cur.length) flush();

  if (lines.length > maxLines) {
    truncated = true;
    lines.length = maxLines;
    const last = lines[maxLines - 1];
    const ellW = measure(ELLIPSIS, font);
    while (last.tokens.length > 0) {
      const t = last.tokens[last.tokens.length - 1];
      if (t.x + t.width + ellW <= maxWidth) break;
      last.tokens.pop();
    }
    const endX = last.tokens.length ? last.tokens[last.tokens.length - 1].x + last.tokens[last.tokens.length - 1].width : 0;
    const tone = last.tokens.length ? last.tokens[last.tokens.length - 1].tone : "ink";
    last.tokens.push({ text: ELLIPSIS, tone, x: endX, width: ellW });
    last.width = endX + ellW;
  }

  return { lines, truncated };
}

/**
 * The largest size in [minSize, maxSize] (stepping down by `step`) at which the
 * segments wrap into `maxLines` without truncation. Falls back to `minSize`,
 * where the caller lets `wrapSegments` ellipsize.
 */
export function fitFontSize(
  segments: CopySegment[],
  measure: Measure,
  opts: { maxWidth: number; maxLines: number; maxSize: number; minSize: number; weight: number; step?: number },
): number {
  const step = opts.step ?? 2;
  for (let size = opts.maxSize; size >= opts.minSize; size -= step) {
    const { truncated } = wrapSegments(segments, measure, {
      maxWidth: opts.maxWidth,
      maxLines: opts.maxLines,
      font: { size, weight: opts.weight },
    });
    if (!truncated) return size;
  }
  return opts.minSize;
}

/**
 * The largest size at which ONE line of `text` fits `maxWidth`, stepping down
 * from `maxSize`; `minSize` when nothing fits, and the caller then decides
 * (never clips). This is how a display figure stays inside its card at any
 * value: the pledge figure card measures "$999,999" through it before painting.
 */
export function fitSingleLine(
  text: string,
  measure: Measure,
  opts: { maxWidth: number; maxSize: number; minSize: number; weight: number; step?: number },
): number {
  const step = opts.step ?? 2;
  for (let size = opts.maxSize; size >= opts.minSize; size -= step) {
    if (measure(text, { size, weight: opts.weight }) <= opts.maxWidth) return size;
  }
  return opts.minSize;
}

/** Cut a single line to `maxWidth` with an ellipsis; unchanged when it fits. */
export function ellipsize(text: string, measure: Measure, font: FontSpec, maxWidth: number): string {
  if (measure(text, font) <= maxWidth) return text;
  const chars = Array.from(text);
  const ellW = measure(ELLIPSIS, font);
  let end = chars.length;
  while (end > 0) {
    const candidate = chars.slice(0, end).join("").replace(/\s+$/, "");
    if (measure(candidate, font) + ellW <= maxWidth) return candidate + ELLIPSIS;
    end -= 1;
  }
  return ELLIPSIS;
}

/**
 * Truncate to WHOLE WORDS: the longest word-prefix that fits `maxWidth`, no
 * ellipsis stub ("Dario", never "Dario Amo…"). An axis label is a pointer, not
 * a sentence — a clean first name reads; a mid-word stub reads as a defect
 * (review round 3, J2). Only when even the first word is too wide does it fall
 * back to a mid-word ellipsis (a 40-char single word cannot wrap).
 */
export function truncateByWord(text: string, measure: Measure, font: FontSpec, maxWidth: number): string {
  const clean = text.trim();
  if (measure(clean, font) <= maxWidth) return clean;
  const words = clean.split(/\s+/);
  let out = "";
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (measure(next, font) > maxWidth) break;
    out = next;
  }
  return out || ellipsize(words[0] ?? "", measure, font, maxWidth);
}

/**
 * The generic card's "Get {guest} on {podcast}" pair sentence: fit BOTH names
 * into `maxWidth` with at most ONE ellipsis (review round 3, G1 — the old
 * fixed 300px guest budget plus a 420px line cap produced two ellipses in nine
 * words). Shrink first (maxSize → minSize); when the floor still does not fit,
 * ellipsize the LONGER name only, to whatever the rest of the sentence leaves.
 * When even the SHORTER name plus the scaffold leaves no legible budget for
 * the longer one, returns null — a second ellipsis is never an option, so the
 * caller's marks carry the pair and the sentence is dropped (the review's own
 * escape hatch for two long names).
 */
export function fitPairSentence(
  guest: string,
  show: string,
  measure: Measure,
  opts: { maxWidth: number; maxSize: number; minSize: number; weight: number },
): { size: number; guest: string; show: string } | null {
  const line = (g: string, s: string) => `Get ${g} on ${s}`;
  for (let size = opts.maxSize; size >= opts.minSize; size -= 1) {
    if (measure(line(guest, show), { size, weight: opts.weight }) <= opts.maxWidth) return { size, guest, show };
  }
  const font: FontSpec = { size: opts.minSize, weight: opts.weight };
  const longerIsGuest = measure(guest, font) >= measure(show, font);
  const fixed = longerIsGuest ? measure(line("", show), font) : measure(line(guest, ""), font);
  const budget = opts.maxWidth - fixed;
  if (budget < 40) return null;
  return longerIsGuest
    ? { size: opts.minSize, guest: ellipsize(guest, measure, font, budget), show }
    : { size: opts.minSize, guest, show: ellipsize(show, measure, font, budget) };
}

/**
 * A "{name}{tail}" line where the TAIL is the fact and must survive: cut the
 * name to whatever the tail leaves, never the tail. Returns both parts, the name
 * ellipsized when it had to be. The line "Maximilian … leads with 1,003 votes"
 * still says the number; "Maximilian Alexander von Habsburg-Lothringen…" does not.
 */
export function ellipsizeNameKeepTail(
  name: string,
  tail: string,
  measure: Measure,
  font: FontSpec,
  maxWidth: number,
): { name: string; tail: string } {
  const tailW = measure(tail, font);
  return { name: ellipsize(name, measure, font, Math.max(0, maxWidth - tailW)), tail };
}

/**
 * The CTA pill's fit rule: the pill grows with the label up to `maxWidth`;
 * over it, the text size steps down ONCE (to `stepSize`), and only then the
 * label is ellipsized at the stepped size. Returns what to draw.
 */
export function fitCtaLabel(
  label: string,
  measure: Measure,
  opts: { size: number; stepSize: number; weight: number; padX: number; maxWidth: number },
): { label: string; size: number; width: number } {
  const widthAt = (text: string, size: number) => measure(text, { size, weight: opts.weight }) + opts.padX * 2;
  if (widthAt(label, opts.size) <= opts.maxWidth) return { label, size: opts.size, width: Math.round(widthAt(label, opts.size)) };
  if (widthAt(label, opts.stepSize) <= opts.maxWidth) return { label, size: opts.stepSize, width: Math.round(widthAt(label, opts.stepSize)) };
  const cut = ellipsize(label, measure, { size: opts.stepSize, weight: opts.weight }, opts.maxWidth - opts.padX * 2);
  return { label: cut, size: opts.stepSize, width: opts.maxWidth };
}

/**
 * Bar widths for a small ranked chart: proportional to the leader (the leader
 * fills `maxWidth`), with a floor so a non-zero value is never invisible. Zero
 * stays zero: a bar for a count of 0 would be a claim.
 */
export function barWidths(values: number[], maxWidth: number, minWidth: number): number[] {
  const leader = Math.max(0, ...values);
  if (leader <= 0) return values.map(() => 0);
  return values.map((v) => (v <= 0 ? 0 : Math.max(minWidth, Math.round((v / leader) * maxWidth))));
}
