import { useSyncExternalStore } from "react";

/**
 * The viewer's clock as an ISO string, refreshed each minute; `null` on the
 * server and during hydration. The Pages dashboard read `new Date()` in render
 * (safe there only because its list is always empty on the first paint); a
 * store keeps render pure and still lets a dashboard left open catch up across
 * a window-notice threshold.
 */
let minute = -1;
let snapshot: string | null = null;

function read(): string {
  const now = Date.now();
  const current = Math.floor(now / 60_000);
  if (current !== minute || snapshot === null) {
    minute = current;
    snapshot = new Date(now).toISOString();
  }
  return snapshot;
}

function subscribe(onChange: () => void): () => void {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}

export function useMinuteClock(): string | null {
  return useSyncExternalStore(subscribe, read, () => null);
}
