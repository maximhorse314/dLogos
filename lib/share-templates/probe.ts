/**
 * Is a stored share image there yet: a HEAD on its public storage URL.
 *
 * The bucket answers an existing object with 200 (CORS open) and a missing one
 * with 400 `NoSuchKey`, so `res.ok` is the answer. Every probe carries its own
 * `?probe=<n>` so neither the browser nor the CDN hands back a cached miss.
 * One helper for the browser (the skeleton waits on it) and the server (og:image, and
 * whether a refreshing image is due: `statShareImage` also reads `Last-Modified`).
 *
 * THE ONE POLLING SCHEDULE. Every card that waits for its image polls through
 * `waitForShareImage`; nothing keeps its own interval. Exponential backoff so
 * storage is not flooded: the first probe 2 s after the fire-and-forget call,
 * then 4 s, 8 s, 16 s, ... until the total wait would pass the cap.
 */

const PROBE_TIMEOUT_MS = 5_000;
export const PROBE_FIRST_DELAY_MS = 2_000;
/** 2 + 4 + 8 + 16 + 32 s: five probes, about a minute. */
export const PROBE_TOTAL_CAP_MS = 62_000;

export type ProbeResult = "exists" | "missing" | "unknown";

/** One HEAD's answer: the state, and for an existing object its `Last-Modified` (epoch ms), when sent. */
export interface ProbeStat {
  state: ProbeResult;
  modifiedAt: number | null;
}

/** One HEAD. "unknown" (offline, 5xx, 429, timeout) says nothing about the object. */
export async function statShareImage(url: string, n: number = 0): Promise<ProbeStat> {
  try {
    const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}probe=${Date.now().toString(36)}-${n}`, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (res.ok) {
      const modified = Date.parse(res.headers?.get("last-modified") ?? "");
      return { state: "exists", modifiedAt: Number.isNaN(modified) ? null : modified };
    }
    return { state: res.status >= 400 && res.status < 500 && res.status !== 429 ? "missing" : "unknown", modifiedAt: null };
  } catch {
    return { state: "unknown", modifiedAt: null };
  }
}

/**
 * Is the image there. `since` (epoch ms): the object counts only when its `Last-Modified` is at
 * or after it (a regenerated image lands on the same address, so a waiting client must not take
 * the old file). `Last-Modified` has whole seconds, so `since` is compared at second precision;
 * an object without the header is taken as it is.
 */
export async function probeShareImage(url: string, n: number = 0, since?: number): Promise<ProbeResult> {
  const { state, modifiedAt } = await statShareImage(url, n);
  if (state !== "exists" || since === undefined || modifiedAt === null) return state;
  return modifiedAt >= Math.floor(since / 1000) * 1000 ? "exists" : "missing";
}

/** The waits before each probe: 2 s, then doubling, while the running total stays within the cap. */
export function probeDelays(totalCapMs: number = PROBE_TOTAL_CAP_MS, firstMs: number = PROBE_FIRST_DELAY_MS): number[] {
  const delays: number[] = [];
  let total = 0;
  for (let d = firstMs; total + d <= totalCapMs; d *= 2) {
    delays.push(d);
    total += d;
  }
  return delays;
}

export interface WaitOptions {
  /** The total wait before giving up (the card then shows its designed failure state). */
  totalCapMs?: number;
  /** Abort on unmount: polling stops at once. */
  signal?: AbortSignal;
  /** Epoch ms the draw was fired at: only an object modified at or after it counts (`probeShareImage`). */
  since?: number;
}

function sleep(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve(false);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Poll until the image exists (true) or the cap is reached or the caller aborts
 * (false). Call it right after the fire-and-forget action returns the URL; show
 * the skeleton until it resolves true, then the URL (without the probe param).
 */
export async function waitForShareImage(url: string, { totalCapMs = PROBE_TOTAL_CAP_MS, signal, since }: WaitOptions = {}): Promise<boolean> {
  const delays = probeDelays(totalCapMs);
  for (let n = 0; n < delays.length; n++) {
    if (!(await sleep(delays[n], signal))) return false;
    if ((await probeShareImage(url, n + 1, since)) === "exists") return true;
  }
  return false;
}
