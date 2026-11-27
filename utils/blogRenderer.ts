/**
 * Blog Renderer — Custom marked configuration for blog post HTML generation.
 * Handles Markdown→HTML conversion with support for dLogos internal link embeds.
 *
 * dLogos URLs in standalone paragraphs (a paragraph containing only a link) are
 * detected and replaced with rich embed card HTML. Inline links remain as normal <a> tags.
 */

import { marked } from "marked";
import { renderDLogosEmbedHtml, DLogosEmbedData } from "@/lib/blog/embedHtml";

// Pattern to detect dLogos internal URLs
const DLOGOS_URL_PATTERNS = [
  // Podcast page: /podcasts/{slug}
  {
    regex: /^https?:\/\/(?:www\.)?(?:dlogos\.app|podcastshaper\.com|localhost:\d+)\/podcasts\/([^/\s?#]+)\/?$/,
    type: "podcast" as const,
  },
  // Guest page: /podcasts/{slug}/guests/{handle}
  {
    regex: /^https?:\/\/(?:www\.)?(?:dlogos\.app|podcastshaper\.com|localhost:\d+)\/podcasts\/([^/\s?#]+)\/guests\/([^/\s?#]+)\/?$/,
    type: "guest" as const,
  },
  // Topic (generic — any path with /topics/)
  {
    regex: /^https?:\/\/(?:www\.)?(?:dlogos\.app|podcastshaper\.com|localhost:\d+)\/.*topics?\/?/,
    type: "topic" as const,
  },
];

/**
 * Detect if a URL is an internal dLogos link and return its type.
 */
function detectDLogosUrl(url: string): { type: DLogosEmbedData["type"]; matches: RegExpMatchArray } | null {
  for (const pattern of DLOGOS_URL_PATTERNS) {
    const matches = url.match(pattern.regex);
    if (matches) {
      return { type: pattern.type, matches };
    }
  }
  return null;
}

/**
 * Convert Markdown to HTML with dLogos embed support.
 * Standalone dLogos URLs (bare URL on its own line) become rich embed cards.
 */
export async function renderBlogMarkdown(markdown: string): Promise<string> {
  // Pre-process: detect standalone dLogos URLs (bare URL on a line by itself)
  // and wrap them with a marker so we can replace them after marked processing
  const EMBED_MARKER_PREFIX = "<!--dlogos-embed:";
  const EMBED_MARKER_SUFFIX = "-->";

  let processedMarkdown = markdown;

  // Find bare URLs on their own lines (not already in markdown link syntax)
  const lines = processedMarkdown.split("\n");
  const processedLines = lines.map((line) => {
    const trimmed = line.trim();
    // Skip if it's inside markdown link syntax [text](url) or already a marker
    if (trimmed.startsWith("[") || trimmed.startsWith("!") || trimmed.startsWith("<!--")) {
      return line;
    }
    // Check if the entire line is just a URL
    const urlMatch = trimmed.match(/^(https?:\/\/[^\s]+)$/);
    if (urlMatch) {
      const detection = detectDLogosUrl(urlMatch[1]);
      if (detection) {
        return `${EMBED_MARKER_PREFIX}${urlMatch[1]}${EMBED_MARKER_SUFFIX}`;
      }
    }
    return line;
  });

  processedMarkdown = processedLines.join("\n");

  // Run marked
  let html = await marked.parse(processedMarkdown);

  // Post-process: replace embed markers with actual embed HTML
  const markerRegex = new RegExp(
    `<p>${escapeRegex(EMBED_MARKER_PREFIX)}(.*?)${escapeRegex(EMBED_MARKER_SUFFIX)}</p>`,
    "g"
  );

  html = html.replace(markerRegex, (_match, url: string) => {
    const detection = detectDLogosUrl(url);
    if (!detection) return `<p><a href="${url}">${url}</a></p>`;

    const embed: DLogosEmbedData = {
      type: detection.type,
      url,
      title: getTitleFromUrl(url, detection.type),
      description: undefined,
      imageUrl: undefined,
    };

    return renderDLogosEmbedHtml(embed);
  });

  return html;
}

/**
 * Simple title extraction from URL path segments.
 * In production, this could fetch actual data from the API for richer cards.
 */
function getTitleFromUrl(url: string, type: DLogosEmbedData["type"]): string {
  try {
    const pathname = new URL(url).pathname;
    const segments = pathname.split("/").filter(Boolean);

    if (type === "podcast" && segments.length >= 2) {
      return formatSlug(segments[1]);
    }
    if (type === "guest" && segments.length >= 4) {
      return `@${segments[3]} on ${formatSlug(segments[1])}`;
    }
    return formatSlug(segments[segments.length - 1] || "dLogos");
  } catch {
    return "dLogos";
  }
}

function formatSlug(slug: string): string {
  return slug
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Simple markdown-to-HTML conversion without embed processing.
 * Used when embed processing isn't needed (e.g., API route).
 */
export async function renderSimpleMarkdown(markdown: string): Promise<string> {
  return marked.parse(markdown);
}
