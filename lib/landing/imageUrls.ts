import { renderableImage } from "@/lib/images/renderable";

/*
 * Pure (no React), so Server Components can use them.
 */

/**
 * Render-ready image URL for `next/image`, or "" (the caller draws initials). No proxy
 * (CLAUDE.md §3 rule 11): `lib/images/renderable.ts` resolves a bare avatar filename, unwraps an
 * old proxied URL and refuses anything that is not https or same-origin.
 */
export function img(url: string): string {
  return renderableImage(url, "person") ?? "";
}

/**
 * Megaphone/imgix artwork ships with max-w=3000 baked in, which takes seconds
 * to cold-render for a 64px tile (j337). Rebuild the query for a small square.
 */
export function artThumb(url: string, size = 320): string {
  const src = renderableImage(url, "show") ?? "";
  try {
    const u = new URL(src);
    if (u.hostname === "imgix.net" || u.hostname.endsWith(".imgix.net")) {
      u.search = `?w=${size}&h=${size}&fit=crop&auto=format,compress`;
      return u.toString();
    }
  } catch {
    /* a relative or empty source keeps its form */
  }
  return src;
}
