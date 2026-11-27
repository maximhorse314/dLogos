export function htmlToMarkdown(html: string): string {
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript>([\s\S]*?)<\/noscript>/gi, "$1");

  const titleMatch = s.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const metaDesc = s.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i);
  const ogDesc = s.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i);
  const canonical = s.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i);
  // Array.from instead of spread — tsconfig target is es5; spreading iterators
  // would require --downlevelIteration. Array.from works at every target.
  const jsonLdMatches = Array.from(
    html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
  );

  const head = [
    `# ${(titleMatch?.[1] || "(no <title>)").trim()}`,
    "",
    `- **canonical**: ${canonical?.[1] || "(none)"}`,
    `- **meta description**: ${metaDesc?.[1] || "(none)"}`,
    `- **og:description**: ${ogDesc?.[1] || "(none)"}`,
    `- **JSON-LD blocks**: ${jsonLdMatches.length}`,
    "",
  ].join("\n");

  const bodyMatch = s.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const body = bodyMatch ? bodyMatch[1] : s;
  const mainMatch = body.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  const target = mainMatch ? mainMatch[1] : body;

  const md = target
    .replace(/<\/(h[1-6])>/gi, "\n")
    .replace(/<h1[^>]*>/gi, "\n# ")
    .replace(/<h2[^>]*>/gi, "\n## ")
    .replace(/<h3[^>]*>/gi, "\n### ")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/li>/gi, "")
    .replace(/<br\s*\/?>(\s*)/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<p[^>]*>/gi, "")
    .replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => {
      const t = text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      return t ? `[${t}](${href})` : "";
    })
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  let jsonLdOut = "";
  if (jsonLdMatches.length) {
    jsonLdOut =
      "\n\n---\n\n## JSON-LD\n\n" +
      jsonLdMatches
        .map((m, i) => {
          try {
            const parsed = JSON.parse(m[1].trim());
            return `### Block ${i + 1}\n\n\`\`\`json\n${JSON.stringify(parsed, null, 2)}\n\`\`\``;
          } catch {
            return `### Block ${i + 1} (unparsed)\n\n\`\`\`\n${m[1].trim()}\n\`\`\``;
          }
        })
        .join("\n\n");
  }

  return `${head}\n---\n\n${md}${jsonLdOut}\n`;
}
