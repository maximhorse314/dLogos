/**
 * Pure transforms of a post's stored HTML, run on the server.
 *
 * `demoteH1s` and `estimateReadTime` are the Pages route's own
 * (`components/blog/BlogPostContent.tsx`, `pages/blog/[slug].tsx`).
 * `extractToc` is what `components/blog/BlogToc.tsx` read from the DOM after
 * mount — every `h2[id]` of the rendered body, labelled with its text minus
 * the `.num` eyebrow — computed from the HTML instead, so the table of
 * contents is in the first paint rather than appearing after hydration.
 */

export interface TocItem {
  id: string;
  text: string;
}

/** Demote h1 → h2 in stored blog content: the page's hero owns the one <h1>. */
export function demoteH1s(html: string): string {
  return html.replace(/<(\/?)h1(\s|>)/gi, "<$1h2$2");
}

export function estimateReadTime(html: string | null): number {
  if (!html) return 1;
  const text = html
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const words = text.split(" ").length;
  return Math.max(1, Math.round(words / 238));
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: "\"",
  apos: "'",
  nbsp: " ",
};

/** The text a browser would put in `textContent` for an HTML fragment. */
export function textOf(fragment: string): string {
  return fragment.replace(/<[^>]*>/g, "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? entity;
  });
}

const H2 = /<h2\b([^>]*)>([\s\S]*?)<\/h2\s*>/gi;
const ID_ATTR = /(?:^|\s)id\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const NUM_SPAN = /<([a-z][a-z0-9]*)\b[^>]*\bclass\s*=\s*(?:"[^"]*\bnum\b[^"]*"|'[^']*\bnum\b[^']*')[^>]*>([\s\S]*?)<\/\1\s*>/i;

/** Every `h2[id]` of the (already demoted) body, in document order. */
export function extractToc(html: string): TocItem[] {
  const items: TocItem[] = [];
  for (const match of Array.from(html.matchAll(H2))) {
    const id = ID_ATTR.exec(match[1]);
    if (!id) continue;
    const inner = match[2];
    const num = NUM_SPAN.exec(inner);
    const full = textOf(inner);
    // As the original: the `.num` text is removed from the heading's text once.
    const text = (num ? full.replace(textOf(num[2]), "") : full).trim();
    items.push({ id: textOf(id[1] ?? id[2] ?? id[3] ?? ""), text });
  }
  return items;
}
