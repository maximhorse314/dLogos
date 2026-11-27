/**
 * Strips HTML tags from a string and decodes common HTML entities.
 * Covers the RSS-description cases we actually hit: named entities
 * (&amp; &lt; &gt; &quot; &apos; &nbsp;) and numeric refs (&#39;, &#x27;).
 */
export function stripHtml(html: string | null | undefined): string {
  if (!html) return "";
  const NAMED: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: "\"",
    apos: "'",
    nbsp: " ",
  };
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-zA-Z]+);/g, (match, name) => NAMED[name.toLowerCase()] ?? match)
    .replace(/\s+/g, " ")
    .trim();
}

