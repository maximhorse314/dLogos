import { extractNameFromXHandle } from "@/utils/utils";

/**
 * Ensures a URL is absolute by adding the base URL if needed
 * Critical for social media preview crawlers which require absolute URLs
 * @param url The URL to ensure is absolute
 * @param baseUrl The base URL to prepend if the URL is relative (defaults to site URL)
 * @returns An absolute URL
 */
export function ensureAbsoluteUrl(url: string | undefined | null, baseUrl?: string): string {
  // Return default image if no URL provided
  if (!url) return `${getBaseUrl()}/logo_meta.jpg`;
  
  // If already absolute, return as is
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  
  // Determine base URL to use
  const base = baseUrl || getBaseUrl();
  
  // Ensure proper path joining
  const separator = url.startsWith("/") ? "" : "/";
  
  return `${base}${separator}${url}`;
}

/**
 * Get the base URL of the site based on environment
 * @returns The base URL of the site
 */
export function getBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_BASE_URL || 
    "https://dlogos.xyz"
  );
}

export function getSpeakerProfilePath(profile?: {
  username?: string | null;
  x_handle?: string | null;
} | null): string | null {
  const slug = profile?.username || extractNameFromXHandle(profile?.x_handle);

  if (!slug || slug === "Unknown") {
    return null;
  }

  return `/profiles/${encodeURIComponent(slug)}`;
}

export function getSpeakerProfileUrl(
  profile?: {
    username?: string | null;
    x_handle?: string | null;
  } | null,
  baseUrl: string = getBaseUrl()
): string | null {
  const path = getSpeakerProfilePath(profile);

  return path ? `${baseUrl}${path}` : null;
}

/**
 * Generates a canonical URL for a petition using slug
 * @param petitionSlug The slug of the petition
 * @returns A canonical URL for the petition
 */
export function getPetitionUrl(petitionSlug: string): string {
  return `${getBaseUrl()}/petitions/${petitionSlug}`;
}
