import type { V3Activity } from "@/lib/podcast/v3Types";

/** The newest row counts as live for this long; after it the light along the band's top edge stops. */
export const LIVE_WINDOW_MS = 48 * 60 * 60 * 1000;

/** The newest row, by its own timestamp (the page appends boosts and pledges after the votes, so order is not age). */
export function newestActivity(activities: readonly V3Activity[]): V3Activity | null {
  let best: V3Activity | null = null;
  let bestAt = -Infinity;
  for (const a of activities) {
    const at = Date.parse(a.createdAt);
    if (Number.isFinite(at) && at > bestAt) {
      best = a;
      bestAt = at;
    }
  }
  return best;
}

/** Live when the newest row is recent. A quiet page's band sits still rather than claiming a pulse it does not have. */
export function isLive(newest: Pick<V3Activity, "createdAt"> | null, now: number): boolean {
  if (!newest) return false;
  const at = Date.parse(newest.createdAt);
  return Number.isFinite(at) && now - at <= LIVE_WINDOW_MS;
}
