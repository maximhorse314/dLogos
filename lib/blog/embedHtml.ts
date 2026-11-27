/**
 * The blog embed card (was components/blog/DLogosEmbedCard) — rich preview card for internal dLogos links in blog posts.
 * Renders podcast, guest, and topic links as styled cards with OG-style previews.
 * Used in SSR context (rendered as static HTML in content_html).
 */

export interface DLogosEmbedData {
  type: "podcast" | "guest" | "topic";
  url: string;
  title: string;
  description?: string;
  imageUrl?: string;
  stats?: string; // e.g. "42 nominations" or "128 votes"
}

/**
 * Generate static HTML for a dLogos embed card.
 * Used server-side during content_html generation.
 */
export function renderDLogosEmbedHtml(embed: DLogosEmbedData): string {
  const borderGradient =
    embed.type === "podcast"
      ? "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)"
      : embed.type === "guest"
        ? "linear-gradient(135deg, #f59e0b, #d97706, #b45309)"
        : "linear-gradient(135deg, #5eead4, #14b8a6, #0d9488)";

  const typeLabel =
    embed.type === "podcast"
      ? "Podcast"
      : embed.type === "guest"
        ? "Guest"
        : "Topic";

  const imagePart = embed.imageUrl
    ? `<img src="${escapeHtml(embed.imageUrl)}" alt="${escapeHtml(embed.title)}" style="width:64px;height:64px;border-radius:8px;object-fit:cover;flex-shrink:0;" />`
    : "";

  const statsPart = embed.stats
    ? `<span style="font-size:12px;color:#a096ab;">${escapeHtml(embed.stats)}</span>`
    : "";

  return `<a href="${escapeHtml(embed.url)}" target="_blank" rel="noopener noreferrer" class="dlogos-embed-card" style="display:flex;gap:16px;align-items:center;padding:16px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.1);text-decoration:none;margin:24px 0;transition:background 0.2s;">
  ${imagePart}
  <div style="flex:1;min-width:0;">
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
      <span style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;padding:2px 8px;border-radius:9999px;background:${borderGradient};color:white;">${typeLabel}</span>
      ${statsPart}
    </div>
    <div style="font-size:16px;font-weight:600;color:white;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(embed.title)}</div>
    ${embed.description ? `<div style="font-size:13px;color:#a096ab;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(embed.description)}</div>` : ""}
  </div>
</a>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
