// DEPRECATED (architecture v2, 2026-10-12), retired 2026-10-14: the image proxy is gone; kept, unbuilt, for the parked Pages code that imports it. Live code uses `imageUrlOr` / `renderableImage` / `unwrapProxiedImage` (lib/images/renderable.ts). See docs/features/api/route-ledger.md.
/**
 * Trusted CDN domains that don't need proxying
 * These are reliable podcast hosting CDNs with proper CORS and large file support
 */
const TRUSTED_CDN_DOMAINS = [
  "megaphone.imgix.net",
  "image.simplecastcdn.com",
  "is1-ssl.mzstatic.com",
  "content.production.cdn.art19.com",
  "art19.com",
  "imgix.net",
  "cloudfront.net",
  "buzzsprout.com",
  "libsyn.com",
  "transistor.fm",
  "transistorcdn.com", // Transistor's migrated image CDN
  "castos.com",
  "blubrry.com",
  "captivate.fm",
  "fireside.fm",
  "lexfridman.com", // Lex Fridman Podcast - self-hosted, large artwork files
];

/**
 * OUR OWN Supabase project's storage host, derived from the env var rather
 * than a bare "supabase.co" suffix — a podcast's `image_url` is frequently
 * hosted on SOMEONE ELSE's Supabase project (their own admin uploaded it to
 * their own bucket), and a bare-suffix match trusted that host too, skipping
 * our proxy for artwork we have no CORS/reachability guarantee on at all.
 */
function ownSupabaseHostname(): string | null {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").hostname || null;
  } catch {
    return null;
  }
}

/**
 * Check if a URL is from a trusted CDN that doesn't need proxying
 */
function isTrustedCDN(imageUrl: string): boolean {
  try {
    const hostname = new URL(imageUrl).hostname;
    if (TRUSTED_CDN_DOMAINS.some(domain => hostname === domain || hostname.endsWith(`.${domain}`))) {
      return true;
    }
    const ownHost = ownSupabaseHostname();
    return !!ownHost && hostname === ownHost;
  } catch {
    return false;
  }
}

/**
 * Generate a proxied image URL for external images
 * @deprecated The image proxy is retired (architecture v2): use `imageUrlOr` or `renderableImage` from `@/lib/images/renderable` and render with next/image.
 * This allows us to serve all images through our domain, with caching
 * 
 * @param imageUrl - The original external image URL
 * @param options - Optional parameters for the proxy
 * @returns Proxied image URL or fallback
 */
export function getProxiedImageUrl(
  imageUrl: string | null | undefined,
  options?: {
    fallback?: string;
    useProxy?: boolean; // Set to false to use original URL
  }
): string {
  const { fallback = "/images/podcast_banner.png", useProxy = true } = options || {};

  // Return fallback if no URL provided
  if (!imageUrl || typeof imageUrl !== "string") {
    return fallback;
  }

  // Don't proxy local images or data URLs
  if (
    imageUrl.startsWith("/") ||
    imageUrl.startsWith("data:") ||
    imageUrl.includes(process.env.NEXT_PUBLIC_APP_URL || "dlogos.xyz")
  ) {
    return imageUrl;
  }

  // Don't proxy trusted CDNs - serve directly for better performance and large file support
  if (isTrustedCDN(imageUrl)) {
    return imageUrl;
  }

  // If proxy is disabled, return original URL
  if (!useProxy) {
    return imageUrl;
  }

  try {
    // Validate URL
    new URL(imageUrl);
    
    // Encode the URL for the query parameter
    const encodedUrl = encodeURIComponent(imageUrl);
    
    // Return proxied URL
    return `/api/v2/image-proxy?url=${encodedUrl}`;
  } catch (error) {
    console.warn("Invalid image URL:", imageUrl);
    return fallback;
  }
}

/**
 * Batch transform image URLs for multiple items
 * @deprecated The image proxy is retired (architecture v2): use `imageUrlOr` or `renderableImage` from `@/lib/images/renderable` and render with next/image.
 */
export function transformImageUrls<T extends Record<string, any>>(
  items: T[],
  imageFields: (keyof T)[],
  options?: { useProxy?: boolean }
): T[] {
  return items.map(item => {
    const transformed = { ...item };
    imageFields.forEach(field => {
      if (field in transformed) {
        transformed[field] = getProxiedImageUrl(transformed[field] as string, options) as T[keyof T];
      }
    });
    return transformed;
  });
}

/**
 * Check if an image URL needs proxying
 * @deprecated The image proxy is retired (architecture v2): use `imageUrlOr` or `renderableImage` from `@/lib/images/renderable` and render with next/image.
 */
export function needsProxy(imageUrl: string | null | undefined): boolean {
  if (!imageUrl || typeof imageUrl !== "string") {
    return false;
  }

  // Don't proxy local images
  if (
    imageUrl.startsWith("/") ||
    imageUrl.startsWith("data:") ||
    imageUrl.includes(process.env.NEXT_PUBLIC_APP_URL || "dlogos.xyz")
  ) {
    return false;
  }

  // Don't proxy trusted CDNs
  if (isTrustedCDN(imageUrl)) {
    return false;
  }

  return true;
}

export { optimizedImageSrc } from "@/lib/images/renderable";
