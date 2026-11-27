// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export const RESEND_MIN_INTERVAL_MS = 250;
const MAX_RETRIES = 3;
const BACKOFF_MS = [500, 1000, 2000];

let nextAvailable = 0;

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export function __resetThrottleForTests(): void {
  nextAvailable = 0;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function is429(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { statusCode?: number; name?: string };
  return e.statusCode === 429 || e.name === "rate_limit_exceeded";
}

function retryAfterMs(err: unknown, attempt: number): number {
  const headers = (err as { headers?: Record<string, string> })?.headers;
  const ra = headers?.["retry-after"] ?? headers?.["Retry-After"];
  const secs = ra ? Number(ra) : NaN;
  return Number.isFinite(secs) ? secs * 1000 : BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
}

/**
 * Serial throttle (concurrency 1) + retry-on-429. Every Resend call goes through this.
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export async function callResend<T>(fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const wait = Math.max(0, nextAvailable - now);
  nextAvailable = Math.max(now, nextAvailable) + RESEND_MIN_INTERVAL_MS;
  if (wait > 0) await sleep(wait);

  for (let attempt = 0; ; attempt++) {
    let res: T;
    try {
      res = await fn();
    } catch (thrown) {
      if (is429(thrown) && attempt < MAX_RETRIES) {
        await sleep(retryAfterMs(thrown, attempt));
        continue;
      }
      throw thrown;
    }
    const err = (res as { error?: unknown } | null)?.error;
    if (is429(err) && attempt < MAX_RETRIES) {
      await sleep(retryAfterMs(err, attempt));
      continue;
    }
    return res;
  }
}
