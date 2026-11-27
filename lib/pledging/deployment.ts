import { SITE_URL } from "@/lib/seo";

/**
 * The deployment's own hostname, from its site URL env (lib/seo.ts), so the static app shell can
 * seed the pledging gate without reading the Host header (docs/playbooks/caching.md §3).
 */
export const DEPLOYMENT_HOSTNAME: string | null = (() => {
  try {
    return new URL(SITE_URL).hostname.toLowerCase();
  } catch {
    return null;
  }
})();
