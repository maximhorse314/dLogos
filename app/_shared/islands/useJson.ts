import { useEffect, useEffectEvent, useState } from "react";

/**
 * A read after load from a client island (onboarding, ⌘K search, the favourites stars): a GET
 * of one of our `/api/v2/*` routes (`useJson`) or a Server Action (`useRead`). Stands in for the
 * Pages side's SWR hooks without a client data library: one read per key per `ttlMs` (what
 * SWR's `dedupingInterval` bought), shared by every island that asks, and dropped by
 * `forgetJson` when a write makes it stale. A failed read is not kept, so the next ask retries.
 */

export class JsonReadError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const reads = new Map<string, { at: number; promise: Promise<unknown> }>();

/** `load` once per `key` per `ttlMs`, shared by every caller. */
export function readOnce<T>(key: string, load: () => Promise<T>, ttlMs = 0): Promise<T> {
  const hit = reads.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.promise as Promise<T>;
  const promise = load();
  reads.set(key, { at: Date.now(), promise });
  promise.catch(() => {
    if (reads.get(key)?.promise === promise) reads.delete(key);
  });
  return promise;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new JsonReadError(body?.message || body?.error || `HTTP ${res.status}`, res.status);
  return body as T;
}

export function fetchJson<T = unknown>(url: string, ttlMs = 0): Promise<T> {
  return readOnce(url, () => getJson<T>(url), ttlMs);
}

/** Drops every kept read whose key matches, so the next ask goes to the network. */
export function forgetJson(match: (key: string) => boolean): void {
  for (const key of Array.from(reads.keys())) if (match(key)) reads.delete(key);
}

interface Settled<T> {
  key: string;
  data?: T;
  error?: Error;
}

/**
 * `readOnce` as a hook. `key: null` reads nothing; `load` is whatever reads that key. A
 * `refreshOn` window event re-reads it, keeping the last answer on screen meanwhile (SWR's
 * `keepPreviousData`); whoever dispatches it must `forgetJson` first (see
 * `app/_shared/favorites/hooks.ts`, which does it once per event).
 */
export function useRead<T>(
  key: string | null,
  load: () => Promise<T>,
  { ttlMs = 60_000, refreshOn }: { ttlMs?: number; refreshOn?: string } = {},
): { data: T | undefined; error: Error | undefined; isLoading: boolean } {
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [version, setVersion] = useState(0);
  const read = useEffectEvent((k: string) => readOnce(k, load, ttlMs));

  useEffect(() => {
    if (!refreshOn) return;
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(refreshOn, bump);
    return () => window.removeEventListener(refreshOn, bump);
  }, [refreshOn]);

  useEffect(() => {
    if (!key) return;
    let live = true;
    read(key).then(
      (data) => live && setSettled({ key, data }),
      (error: Error) => live && setSettled({ key, error }),
    );
    return () => {
      live = false;
    };
  }, [key, version]);

  const current = key && settled?.key === key ? settled : null;
  return { data: current?.data, error: current?.error, isLoading: !!key && !current };
}

/** A GET of one of our routes, as `useRead`. */
export function useJson<T = unknown>(
  url: string | null,
  options: { ttlMs?: number; refreshOn?: string } = {},
): { data: T | undefined; error: Error | undefined; isLoading: boolean } {
  return useRead<T>(url, () => getJson<T>(url!), options);
}
