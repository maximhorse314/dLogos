/**
 * Blog title helpers.
 *
 * Stored blog post titles may contain a single <em>...</em> span that the
 * article <h1> renders as a gold-gradient clipped italic accent. Everywhere
 * else (meta tags, share URLs, breadcrumbs, JSON-LD, list cards) we need the
 * plain-text version with the tags stripped.
 */

export function stripTitleEmphasis(title: string): string {
  return title
    .replace(/<\/?em>/gi, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
}

/**
 * Render a stored blog title to HTML, converting <em>...</em> to a styled
 * gold-gradient clipped span. Returned HTML is intended for use with
 * dangerouslySetInnerHTML on the article <h1>.
 */
export function renderTitleHtmlWithEmphasis(title: string): string {
  const escape = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const emRegex = /<em>([\s\S]*?)<\/em>/g;
  const parts: string[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = emRegex.exec(title)) !== null) {
    parts.push(escape(title.slice(last, m.index)));
    parts.push(
      `<em style="font-style:italic;font-weight:500;background-image:linear-gradient(135deg, rgb(var(--dld-gold-1)) 0%, rgb(var(--dld-gold-2)) 50%, rgb(var(--dld-gold-3)) 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent">${escape(
        m[1],
      )}</em>`,
    );
    last = m.index + m[0].length;
  }
  parts.push(escape(title.slice(last)));
  return parts.join("");
}
