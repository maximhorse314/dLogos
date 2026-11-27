"use client";
import { useSyncExternalStore } from "react";

/**
 * THE HUB'S READ CACHE, without a client data library (CLAUDE.md §3 rule 8, actions.md §4): one
 * promise per key, kept OUTSIDE render so `use(promise)` inside a `<Suspense>` reads it without
 * re-fetching on every render. A Server Action loads it; `refresh` re-reads it, keeping the current
 * answer on screen until the new one arrives (stale while revalidating; a read that failed is
 * replaced at once, so a retry shows the loading line again); `set` replaces the answer without a
 * request (an optimistic or server-returned value). Keys are the hub's own
 * (`<entity key>:<what>`), so two sections reading one key share one request. The hub clears the
 * cache when it closes (`clearResources`), so each open reads fresh.
 */

type Entry = { promise: Promise<unknown>; version: number; load: () => Promise<unknown>; state: "pending" | "ok" | "error"; value?: unknown; error?: unknown };

const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();

function notify(key: string) {
  listeners.get(key)?.forEach((fn) => fn());
}

function track(key: string, load: () => Promise<unknown>, version: number): Entry {
  const next: Entry = { promise: load(), version, load, state: "pending" };
  const settle = (patch: Partial<Entry>) => {
    Object.assign(next, patch);
    // A non-suspending reader (`useResourceState`) re-renders on the settle.
    if (entries.get(key) === next) {
      next.version += 0.5;
      notify(key);
    }
  };
  next.promise.then(
    (value) => settle({ state: "ok", value }),
    (error) => settle({ state: "error", error }),
  );
  entries.set(key, next);
  return next;
}

function entry<T>(key: string, load: () => Promise<T>): Entry {
  return entries.get(key) ?? track(key, load, 0);
}

/**
 * Load again. A settled answer stays on screen until the new one arrives (then readers re-render
 * with it; a failed re-read keeps the old answer and rejects to the caller). A failed or pending
 * read is replaced at once.
 */
export function refreshResource<T>(key: string, load?: () => Promise<T>): Promise<T> {
  const previous = entries.get(key);
  const loader = (load ?? previous?.load) as (() => Promise<T>) | undefined;
  if (!loader) return Promise.reject(new Error(`hub resource ${key} was never read`));
  if (previous?.state === "ok") {
    return loader().then((value) => {
      setResource(key, value);
      return value;
    });
  }
  const next = track(key, loader, Math.floor(previous?.version ?? 0) + 1);
  notify(key);
  return next.promise as Promise<T>;
}

/** Reload every cached key `match` accepts (a write that changes several reads). */
export function refreshWhere(match: (key: string) => boolean): Promise<unknown[]> {
  return Promise.all(Array.from(entries.keys()).filter(match).map((key) => refreshResource(key).catch(() => undefined)));
}

/** The current answer, when it has settled (for an optimistic update's starting point). */
export async function peekResource<T>(key: string): Promise<T | undefined> {
  const current = entries.get(key);
  return current ? ((await current.promise.catch(() => undefined)) as T | undefined) : undefined;
}

/** Replace the answer with a known value (no request). */
export function setResource<T>(key: string, value: T): void {
  const previous = entries.get(key);
  // A resolved promise React has already read keeps its value: set a fulfilled one so `use` reads it synchronously.
  const promise = Object.assign(Promise.resolve(value), { status: "fulfilled", value });
  entries.set(key, { promise, version: Math.floor(previous?.version ?? 0) + 1, load: previous?.load ?? (() => Promise.resolve(value)), state: "ok", value });
  notify(key);
}

/** Forget everything (the hub closed, or a test ended): the next read loads. */
export function clearResources(): void {
  entries.clear();
}

/** A read the section renders with `HubRead`: its promise and its refresh. */
export interface HubReadable<T> {
  promise: Promise<T>;
  refresh: () => Promise<T>;
}

/** The promise for `key` (loaded on first use) and a `refresh`; read it with `HubRead` (or `use` inside a `HubBoundary`). */
export function useResource<T>(key: string, load: () => Promise<T>): HubReadable<T> {
  useSyncExternalStore(
    (onChange) => {
      const set = listeners.get(key) ?? new Set();
      set.add(onChange);
      listeners.set(key, set);
      return () => set.delete(onChange);
    },
    () => entry(key, load).version,
    () => 0,
  );
  return { promise: entry(key, load).promise as Promise<T>, refresh: () => refreshResource(key, load) };
}

/**
 * The same read without suspending: `{ data, error, isLoading }` for the older admin surfaces (the
 * seeding and manage modals) that still branch on a loading flag instead of `<Suspense>` (tech debt).
 */
export function useResourceState<T>(key: string, load: () => Promise<T>, enabled = true): { data: T | undefined; error: unknown; isLoading: boolean; refresh: () => Promise<T> } {
  useSyncExternalStore(
    (onChange) => {
      const set = listeners.get(key) ?? new Set();
      set.add(onChange);
      listeners.set(key, set);
      return () => set.delete(onChange);
    },
    () => (enabled ? entry(key, load).version : -1),
    () => -1,
  );
  if (!enabled) return { data: undefined, error: undefined, isLoading: false, refresh: () => refreshResource(key, load) };
  const current = entry(key, load);
  return {
    data: current.state === "ok" ? (current.value as T) : undefined,
    error: current.state === "error" ? current.error : undefined,
    isLoading: current.state === "pending",
    refresh: () => refreshResource(key, load),
  };
}
