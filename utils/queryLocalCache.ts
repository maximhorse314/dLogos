// DEPRECATED (architecture v2, 2026-10-12): TanStack/SWR cache plumbing; App Router code holds no client data cache (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
// Lightweight localStorage helpers for seeding TanStack Query's initialData
// from the previous session. Used by sidebar favorites queries so reloads
// render the cached list instantly while a background refetch keeps it fresh.
//
// Not a full PersistQueryClient setup — we only persist the handful of
// sidebar-scoped queries that benefit from offline-first paint, keeping
// localStorage usage bounded and avoiding eviction concerns from a global
// persister.

const PREFIX = "tsq_cache:";

interface Envelope<T> {
  data: T;
  updatedAt: number;
}

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export function readQueryCache<T>(key: string): Envelope<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Envelope<T>;
    if (typeof parsed?.updatedAt !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export function writeQueryCache<T>(key: string, data: T): void {
  if (typeof window === "undefined") return;
  try {
    const envelope: Envelope<T> = { data, updatedAt: Date.now() };
    window.localStorage.setItem(PREFIX + key, JSON.stringify(envelope));
  } catch {
    // Quota / private mode — silently skip; the next render still has
    // TanStack's in-memory cache for the session.
  }
}

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export function clearQueryCache(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {}
}
