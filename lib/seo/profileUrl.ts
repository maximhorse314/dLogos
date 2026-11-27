import { SITE_URL } from "@/lib/seo";

/**
 * Canonical profile URL form on dLogos. The root-rewrite (`/sama`) still
 * works for back-compat (see next.config.js), but every internal link and
 * structured-data emission must use this helper so Google sees one URL
 * per resource. Sitemaps already use this form.
 */
export function profileUrl(handleOrUsername: string | null | undefined): string {
  if (!handleOrUsername) return "/profiles";
  const clean = String(handleOrUsername).replace(/^@/, "").toLowerCase();
  if (!clean) return "/profiles";
  return `/profiles/${encodeURIComponent(clean)}`;
}

export function profileUrlAbsolute(handleOrUsername: string | null | undefined): string {
  return `${SITE_URL}${profileUrl(handleOrUsername)}`;
}
