/**
 * The browser's read of the site-wide CTA config, for a card drawn in the browser (a live editing
 * preview). Its own module, loaded on demand by `renderCandidate`, so the server's draw (which reads
 * the config from the database) never pulls the Server Action in.
 */
import type { ShareCardCtaConfig } from "@/schemas/shareCardCta";
import { loadShareCardCta } from "@/app/_shared/share/shareTemplatesAction";

const TTL_MS = 30_000;
let cached: { at: number; value: Promise<ShareCardCtaConfig | null> } | null = null;

/**
 * Browser read of the config, shared by every render for 30s (a carousel draws
 * many cards at once). Best-effort like the page overrides: SSR, a failed read or
 * a malformed answer resolve to null and the card draws its family design. A
 * failure is never cached.
 */
export function fetchShareCardCta(): Promise<ShareCardCtaConfig | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  const value = (async () => {
    try {
      const reply = await loadShareCardCta();
      if (reply.success) return reply.data;
      console.warn("[share-card-cta] read failed, drawing family defaults:", reply.error);
    } catch (error) {
      console.warn("[share-card-cta] read threw, drawing family defaults:", error);
    }
    cached = null;
    return null;
  })();
  cached = { at: Date.now(), value };
  return value;
}

/** Drop the cached read (the admin editor calls it after a save). */
export function invalidateShareCardCtaCache(): void {
  cached = null;
}
