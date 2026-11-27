/**
 * THE RATE-LIMIT STORE. Every limiter (`guard`'s `limit` step, `withApiSecurity`, the legacy
 * `overLimit`) counts in this one store, so a fan has one budget per `<ip>:<key>` whichever door
 * they come in by.
 *
 * In memory on purpose: Vercel Fluid Compute reuses an instance across concurrent requests, so the
 * map holds. A shared store (Redis, Upstash) is a second implementation of `RateLimitStore`
 * assigned to `rateLimitStore`: one line.
 */
export interface RateLimitStore {
  /** Counts one request against `key`; true while the window allows it, false once over `max`. */
  hit(key: string, max: number, windowMs: number): Promise<boolean>;
}

/**
 * A window expires on read (its next hit starts a new one); above this many keys, every expired
 * window is swept before a new key is added, so long windows (a daily quota) cannot grow the map
 * past the keys still live.
 */
const SWEEP_AT = 10_000;

export function createMemoryStore(now: () => number = Date.now): RateLimitStore & { size(): number } {
  const windows = new Map<string, { count: number; resetTime: number }>();
  const sweep = (t: number) => {
    windows.forEach((w, key) => {
      if (t > w.resetTime) windows.delete(key);
    });
  };
  return {
    async hit(key, max, windowMs) {
      const t = now();
      const existing = windows.get(key);
      if (!existing || t > existing.resetTime) {
        if (!existing && windows.size >= SWEEP_AT) sweep(t);
        windows.set(key, { count: 1, resetTime: t + windowMs });
        return true;
      }
      if (existing.count >= max) return false;
      existing.count++;
      return true;
    },
    size: () => windows.size,
  };
}

export const memoryStore = createMemoryStore();

/** The store every limiter uses. */
export const rateLimitStore: RateLimitStore = memoryStore;
