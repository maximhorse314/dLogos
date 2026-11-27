/**
 * Plain word wrap for one font: at most `maxLines` lines of `maxWidth`, the last
 * ellipsized when the text does not fit. For the cards that set a single run of
 * text (the episode moment, the poll); the tone-carrying headlines use
 * `layout.ts`'s `wrapSegments`.
 */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  let i = 0;
  for (; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= maxWidth || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = words[i];
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line) {
    lines.push(line);
    line = "";
    i = words.length;
  }
  const truncated = i < words.length || line !== "";
  if (lines.length) lines[lines.length - 1] = fit(ctx, lines[lines.length - 1], maxWidth, truncated);
  return lines;
}

/** `text` cut to `maxWidth` with an ellipsis, or with one appended when `more` follows it. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, more: boolean): string {
  if (!more && ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}
