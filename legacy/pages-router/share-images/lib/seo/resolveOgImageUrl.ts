/**
 * Server-side resolution of the OG / Twitter-card image URL.
 *
 * Share images (the `gd` default plus the `c1..c9`, `fb`, `li`, `sl`, `td`, …
 * variants) are generated lazily, client-side, the first time a real browser
 * opens a page. So for any given nomination a requested variant — or even the
 * `gd` default on a never-visited page — may not exist in Supabase Storage yet.
 *
 * `resolveFirstReachableImageUrl` used to HEAD/GET-check each candidate
 * (`imageUrlIsReachable`, below) before trusting it. That check proved
 * unreliable behind the storage bucket's CDN edge cache: it could report a
 * demonstrably-existing object (confirmed instants earlier by the admin hub's
 * own identical check) as unreachable, silently sending crawlers to the
 * avatar/logo fallback instead of an admin's chosen image. Every candidate
 * this resolver sees is already either a `page_config` override or a
 * deterministic storage path, so it now trusts the first non-empty one
 * outright rather than re-verifying it. `imageUrlIsReachable` itself is
 * unchanged and still used directly by the admin hub's SEO-preview tiles,
 * where a real exists/missing answer (not an optimistic guess) is the point.
 */

const DEFAULT_TIMEOUT_MS = 1500;

/**
 * A browser-like User-Agent for the server-side check. Node's `fetch` (undici)
 * sends none by default, and whatever fronts the storage bucket (confirmed
 * live: a 400 on every HEAD *and* every UA-less GET, 200 once a real browser
 * UA is present) treats that as suspicious. Harmless client-side: `User-Agent`
 * is a forbidden header name the Fetch spec makes browsers silently drop when
 * script tries to set it, so this line is a no-op there and the browser's own
 * real UA is what actually goes out.
 */
const BROWSER_LIKE_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

/**
 * Check a URL. Returns true only on a 2xx (or 206 partial-content) response.
 * Any error, non-2xx, or timeout counts as unreachable — the caller falls
 * through to the next candidate. A short timeout bounds the cost added to
 * getServerSideProps so a slow storage backend can never stall page render.
 *
 * A RANGED GET, NOT HEAD. Confirmed live against this app's Supabase Storage
 * bucket: HEAD returns 400 unconditionally (with or without a browser UA), so
 * every candidate always read as unreachable and the resolver silently fell
 * through to the avatar/logo fallback on every request — the object being
 * requested was never actually the problem. `Range: bytes=0-0` gets the same
 * "does this exist" answer as HEAD without HEAD's method restriction, and
 * without downloading the whole image just to check it.
 *
 * `cache: "no-store"` matters now that this also runs in the BROWSER (the admin
 * hub's SEO Preview): without it, a stale cached 200 from an earlier fetch of
 * the same URL (the live page's own `<img>`, or an earlier check in this same
 * tab) reports an object as reachable after it has been deleted — the object
 * this codebase's own `imageExists()` in `lib/canvas-share/generate.ts` guards
 * against the same way, for the same reason.
 *
 * THAT HEADER ONLY GOVERNS THE LOCAL CACHE, THOUGH — confirmed live: even
 * after the fix above, the SEO Preview sometimes still reported a just-deleted
 * object as reachable (Preview worked, the real URL 404s) and, the other way,
 * a just-generated one as missing (a fresh default still served the avatar
 * fallback). Both are one cause: a CDN/edge cache sits in front of the storage
 * bucket, and `cache: "no-store"` cannot reach past it — it is server-side
 * infrastructure, invisible to a client-side cache directive. The CHECK's own
 * request therefore carries a unique query param, forcing a cache MISS at
 * every layer between here and the origin for the sole purpose of getting a
 * true answer. This does not change what is returned or what any caller
 * displays/serves — every caller still holds and uses its own plain `url`;
 * only the fetch made INSIDE this function is ever busted.
 */
export async function imageUrlIsReachable(
  url: string,
  /** `null`: no timeout at all — the share-image gate's choice (it streams last, so a slow answer delays nothing). */
  timeoutMs: number | null = DEFAULT_TIMEOUT_MS,
): Promise<boolean> {
  const controller = new AbortController();
  const timer = timeoutMs === null ? undefined : setTimeout(() => controller.abort(), timeoutMs);
  try {
    const checkUrl = `${url}${url.includes("?") ? "&" : "?"}_edgecheck=${Date.now()}`;
    const res = await fetch(checkUrl, {
      method: "GET",
      headers: { Range: "bytes=0-0", "User-Agent": BROWSER_LIKE_UA },
      cache: "no-store",
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Return the first non-empty candidate URL, else `fallbackUrl` — no existence
 * check (see the module doc above for why). Candidates are in priority order
 * (a `page_config` override first, then deterministic fallbacks), so this is
 * just "pick the best one that was actually supplied."
 */
export async function resolveFirstReachableImageUrl(
  candidates: Array<string | null | undefined>,
  fallbackUrl: string,
): Promise<string> {
  for (const candidate of candidates) {
    if (candidate) return candidate;
  }
  return fallbackUrl;
}
