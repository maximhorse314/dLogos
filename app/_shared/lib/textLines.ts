/**
 * How many lines a text takes in a box of a given width, for the skeleton fits (the pledges pages,
 * the browse indexes' rails). The advance widths are per printable ASCII character at 100 px;
 * anything else counts as an average glyph. Two faces:
 * - the system font stack (the pledges pages): Segoe UI's (Windows), regular and medium/semibold,
 *   so the result is a guess everywhere but the measured system;
 * - Author (`font: "author"`, the browse pages' web font, the same file on every system) at weight
 *   550, measured in Chromium (2026-10-15).
 * Words wrap at spaces only, and a word wider than the box overflows on its own line, as the
 * browser does.
 */

const REGULAR =
  "27,28,39,59,54,82,80,23,30,30,42,68,22,40,22,39,54,54,54,54,54,54,54,54,54,54,22,22,68,68,68,45,96,65,57,62,70,51,49,69,71,27,36,58,47,90,75,75,56,75,60,53,52,69,62,93,59,55,57,30,38,30,68,42,27,51,59,46,59,52,31,59,57,24,24,50,24,86,57,59,59,59,35,42,34,57,48,72,46,48,45,30,24,30,68"
    .split(",")
    .map(Number);
const MEDIUM =
  "27,30,44,59,56,84,72,26,33,33,43,69,24,40,24,41,56,40,56,56,58,56,56,54,56,56,24,24,69,69,69,44,95,67,60,62,72,52,50,70,74,29,40,61,49,92,77,76,58,76,62,54,55,70,64,97,62,58,59,33,40,33,69,42,29,52,60,47,60,53,34,60,58,26,26,52,26,89,58,60,60,60,37,43,36,58,51,76,50,51,46,33,28,33,69"
    .split(",")
    .map(Number);
const AUTHOR_MEDIUM =
  "20,30,38,52,52,72,65,22,30,30,41,52,22,30,22,38,51,34,49,49,51,49,50,49,51,50,24,24,52,52,52,43,86,60,54,55,62,48,47,61,63,24,31,58,45,75,63,67,53,67,55,49,51,60,60,91,61,57,54,31,38,31,52,48,50,47,51,43,51,47,31,47,51,21,21,49,21,78,51,52,51,51,33,39,34,51,48,74,47,48,43,32,20,32,52"
    .split(",")
    .map(Number);
const OTHER = 55;
/** The table's widths are rounded to 1/100 em, so a line that fits by under a pixel is taken as fitting, as the browser's fractional advances do. */
const SLACK = 1;

/** `font: "author"` is Author at weight 550 (its only measured weight); otherwise the system stack. */
export type Type = { px: number; medium?: boolean; font?: "author" };

/** The text's width in px on one line. */
export function textWidth(text: string, type: Type): number {
  const table = type.font === "author" ? AUTHOR_MEDIUM : type.medium ? MEDIUM : REGULAR;
  let units = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    units += code >= 32 && code < 127 ? table[code - 32] : OTHER;
  }
  return (units * type.px) / 100;
}

/** The widest word: the narrowest the text can shrink to (its min-content). */
export function longestWord(text: string, type: Type): number {
  return Math.max(0, ...text.split(/\s+/).map((word) => textWidth(word, type)));
}

/** Lines the text takes at `width` px (at least one). */
export function textLines(text: string, width: number, type: Type): number {
  const space = textWidth(" ", type);
  let lines = 1;
  let used = 0;
  for (const word of text.trim().split(/\s+/)) {
    const w = textWidth(word, type);
    if (used === 0) used = w;
    else if (used + space + w <= width + SLACK) used += space + w;
    else {
      lines += 1;
      used = w;
    }
  }
  return lines;
}

/**
 * Lines of the taller of two texts sharing one flex row (`flex-shrink: 1` each, no wrap) in the
 * `rowWidth` px its other items and gaps leave: each shrinks in proportion to its width, never
 * below its widest word.
 */
export function sharedRowLines(a: { text: string; type: Type }, b: { text: string; type: Type } | null, rowWidth: number): number {
  const wa = textWidth(a.text, a.type);
  const wb = b ? textWidth(b.text, b.type) : 0;
  if (wa + wb <= rowWidth + SLACK) return 1;
  if (!b) return textLines(a.text, rowWidth, a.type);
  let ra = (rowWidth * wa) / (wa + wb);
  let rb = rowWidth - ra;
  const minA = longestWord(a.text, a.type);
  const minB = longestWord(b.text, b.type);
  if (ra < minA) [ra, rb] = [minA, rowWidth - minA];
  else if (rb < minB) [ra, rb] = [rowWidth - minB, minB];
  return Math.max(textLines(a.text, ra, a.type), textLines(b.text, rb, b.type));
}
