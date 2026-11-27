/**
 * Thin client for the Every.org Charity API.
 *
 * See: https://docs.every.org/docs/endpoints/nonprofit-search
 *
 * We use every.org as a read-only directory of verified 501(c)(3) nonprofits
 * to populate dLogos's verified_organizations table. The every.org API returns
 * structured metadata (name, EIN, description, logo URL hosted on Cloudinary,
 * every.org slug and profile URL) that we mirror into our own table.
 *
 * All calls happen server-side so the API key stays out of the client bundle.
 * The key is technically a "public key" per every.org's model, but keeping it
 * server-side lets us rate-limit per dLogos session and keeps the key out of
 * the browser devtools for admin users.
 */

const EVERY_ORG_API_BASE = "https://partners.every.org/v0.2";

export interface EveryOrgNonprofit {
  /** Canonical display name (e.g. "National Alliance on Mental Illness") */
  name: string;
  /** Employer Identification Number — stable 501(c)(3) identifier */
  ein: string;
  /** Short description shown on every.org's profile page */
  description: string;
  /** Cloudinary-hosted logo URL, public and cacheable */
  logoUrl: string | null;
  /** every.org/<slug> canonical profile URL */
  profileUrl: string;
  /** The nonprofit's own website, if known */
  websiteUrl: string | null;
  /** Search-term match annotations (used for highlighting in the admin UI) */
  matchedTerms?: string[];
}

export interface EveryOrgSearchResponse {
  nonprofits: EveryOrgNonprofit[];
}

function getApiKey(): string {
  const key = process.env.EVERY_ORG_API_KEY;
  if (!key) {
    throw new Error(
      "EVERY_ORG_API_KEY is not set. Add it to .env.local. See docs/product/pledging_explained.md for the key source."
    );
  }
  return key;
}

/**
 * Extract the every.org slug from a profile URL like
 * "https://www.every.org/nami" → "nami".
 */
export function extractEveryOrgSlug(profileUrl: string): string | null {
  try {
    const url = new URL(profileUrl);
    const segments = url.pathname.split("/").filter(Boolean);
    return segments[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Search the every.org nonprofit directory.
 *
 * @param query   Free-text search string — name, handle, or cause keyword.
 * @param options take: max results (default 10, hard cap 50 per every.org docs)
 *                causes: cause-category filter, comma-separated for OR logic
 */
export async function searchNonprofits(
  query: string,
  options: { take?: number; causes?: string[] } = {}
): Promise<EveryOrgNonprofit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const apiKey = getApiKey();
  const searchParams = new URLSearchParams({ apiKey });
  const take = options.take ?? 10;
  searchParams.set("take", String(Math.min(Math.max(take, 1), 50)));
  if (options.causes && options.causes.length > 0) {
    searchParams.set("causes", options.causes.join(","));
  }

  const url = `${EVERY_ORG_API_BASE}/search/${encodeURIComponent(trimmed)}?${searchParams.toString()}`;

  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `every.org search failed: ${response.status} ${response.statusText}${body ? ` — ${body}` : ""}`
    );
  }

  const payload = (await response.json()) as EveryOrgSearchResponse;
  return (payload.nonprofits ?? []).map(normalizeNonprofit);
}

/**
 * Look up a single nonprofit by slug or EIN and return the first match.
 * Useful for re-importing the four existing dLogos orgs by their known slugs.
 */
export async function fetchNonprofitBySlugOrEin(
  slugOrEin: string
): Promise<EveryOrgNonprofit | null> {
  let results = await searchNonprofits(slugOrEin, { take: 5 });

  /**
   * A DASHED EIN FINDS NOTHING, AND THAT IS WHY THE OLD ORGS HAD NO LOGO.
   *
   * There is no EIN endpoint here — `searchNonprofits` is every.org's free-text search, and
   * its index holds EINs as nine bare digits. So "62-0646012" returns zero hits while
   * "620646012" returns St. Jude with its Cloudinary logo, and the same holds for
   * "20-3069841" / "203069841" (Against Malaria Foundation). Verified against the live API.
   *
   * Organizations IMPORTED from every.org store `normalizeNonprofit`'s digits-only EIN and
   * so re-sync fine; the ones seeded by hand carry the formatted EIN a human would type, and
   * every re-sync of those failed with "No nonprofit found" — which is also why their
   * `image_url` stayed null and the beneficiary card fell back to initials. The dash is a
   * display convention, not part of the identifier, so it is stripped for the retry rather
   * than being rejected as a bad EIN.
   */
  if (results.length === 0) {
    const digits = slugOrEin.replace(/[^0-9]/g, "");
    if (digits.length === 9 && digits !== slugOrEin.trim()) {
      results = await searchNonprofits(digits, { take: 5 });
    }
  }

  if (results.length === 0) return null;

  // Prefer an exact slug match (profile URL ends with /<slugOrEin>) over the
  // first text hit — the search endpoint returns fuzzy results otherwise.
  const normalized = slugOrEin.replace(/^\//, "").toLowerCase();
  const exact = results.find((n) => {
    const slug = extractEveryOrgSlug(n.profileUrl);
    return (
      slug?.toLowerCase() === normalized ||
      n.ein.replace(/[^0-9]/g, "") === normalized.replace(/[^0-9]/g, "")
    );
  });
  return exact ?? results[0];
}

function normalizeNonprofit(raw: EveryOrgNonprofit): EveryOrgNonprofit {
  return {
    name: raw.name?.trim() ?? "",
    ein: (raw.ein ?? "").replace(/[^0-9]/g, ""),
    description: raw.description?.trim() ?? "",
    logoUrl: raw.logoUrl?.trim() || null,
    profileUrl: raw.profileUrl?.trim() ?? "",
    websiteUrl: raw.websiteUrl?.trim() || null,
    matchedTerms: raw.matchedTerms,
  };
}

/**
 * every.org RETURNS SOME WEBSITES WITHOUT A SCHEME, and the stored value is rendered
 * straight into an `<a href>` (PledgesAdminSection). A bare host there is a RELATIVE
 * path, so `humanetech.com` navigates to `/podcasts/…/humanetech.com` rather than to
 * the charity — a dead link on the one row whose job is to identify the recipient.
 *
 * Verified against the live API: ACLU comes back `http://www.aclu.org` while Center
 * For Humane Technology comes back the bare `humanetech.com`, so this is per-record
 * rather than something a caller can assume either way.
 *
 * `https` and not `http`: we are inventing the scheme, so it may as well be the safe
 * one, and every host every.org lists redirects to it in practice.
 */
export function normalizeOrganizationWebsiteUrl(url: string | null | undefined): string | null {
  const value = url?.trim();
  if (!value) return null;
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

/**
 * Map an every.org search result to the shape we store in verified_organizations.
 * The admin import route uses this to convert a picked search result into a
 * row payload ready for INSERT or UPDATE.
 */
export function mapNonprofitToVerifiedOrgInsert(raw: EveryOrgNonprofit) {
  return {
    name: raw.name,
    display_description: raw.description,
    ein: raw.ein || null,
    website_url: normalizeOrganizationWebsiteUrl(raw.websiteUrl) ?? raw.profileUrl,
    image_url: raw.logoUrl,
    every_org_slug: extractEveryOrgSlug(raw.profileUrl),
    every_org_profile_url: raw.profileUrl,
    is_active: true,
    is_501c3_verified: true,
  };
}

/**
 * A nonprofit as the DETAILS endpoint returns it, which is a different shape from search.
 *
 * `GET /v0.2/nonprofit/<slug>` answers with `{ data: { nonprofit, nonprofitTags } }` and carries
 * `descriptionLong`, `coverImageUrl` and a `primarySlug` that search never returns. The two
 * image fields are DERIVED from `logoCloudinaryId` / `coverImageCloudinaryId` and are ABSENT
 * from the payload when the underlying id is null — which is why they are optional here rather
 * than nullable-and-always-present.
 */
interface EveryOrgNonprofitDetail {
  name?: string;
  ein?: string | null;
  description?: string | null;
  descriptionLong?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  websiteUrl?: string | null;
  profileUrl?: string | null;
  primarySlug?: string | null;
}

export interface EveryOrgNonprofitDetails {
  name: string;
  ein: string | null;
  /** The longer profile copy when every.org has one, else the short line, else null. */
  description: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
  websiteUrl: string | null;
  profileUrl: string | null;
  slug: string | null;
}

/**
 * Fetch one nonprofit's full profile by every.org slug.
 *
 * Richer than `searchNonprofits`, which returns only a name, an EIN, a one-line description and
 * a 24px logo. Returns null for a slug every.org does not know (it answers 404 with a
 * `{message}` body) so a caller can treat "no such organization" as data rather than as failure.
 */
export async function fetchNonprofitDetails(
  slug: string
): Promise<EveryOrgNonprofitDetails | null> {
  const trimmed = slug.trim().replace(/^\//, "");
  if (!trimmed) return null;

  const apiKey = getApiKey();
  const url = `${EVERY_ORG_API_BASE}/nonprofit/${encodeURIComponent(trimmed)}?apiKey=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, { method: "GET", headers: { Accept: "application/json" } });
  if (response.status === 404) return null;
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `every.org nonprofit lookup failed: ${response.status} ${response.statusText}${body ? ` — ${body}` : ""}`
    );
  }

  const payload = (await response.json()) as { data?: { nonprofit?: EveryOrgNonprofitDetail } };
  const raw = payload.data?.nonprofit;
  if (!raw) return null;

  return {
    name: raw.name?.trim() ?? "",
    ein: (raw.ein ?? "").replace(/[^0-9]/g, "") || null,
    description: raw.descriptionLong?.trim() || raw.description?.trim() || null,
    logoUrl: raw.logoUrl?.trim() || null,
    coverImageUrl: raw.coverImageUrl?.trim() || null,
    websiteUrl: raw.websiteUrl?.trim() || null,
    profileUrl: raw.profileUrl?.trim() || null,
    slug: raw.primarySlug?.trim() || trimmed,
  };
}
