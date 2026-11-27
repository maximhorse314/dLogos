import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import type { CreateFromWebData, WebPeopleSearchResult } from "@/services/webPeopleSearch/types";
import { hasWebSearchBudget, spendWebSearch } from "@/lib/people-search/webSearchBudget";

/**
 * "From the web" reads and writes for App Router islands — the App copies of
 * `hooks/queries/useWebPeopleSearch` and `hooks/queries/useCreateNomineeFromWeb`,
 * without TanStack: the same route calls, captures, session budget and cache
 * lifetimes (fresh for 30 min, kept for 60), in a module-level cache.
 */

export type WebPeopleSurface = "engage_picker" | "search_overlay" | "admin_hosts";

const FRESH_MS = 30 * 60 * 1000;
const KEEP_MS = 60 * 60 * 1000;

const answers = new Map<string, { data: WebPeopleSearchResult; at: number }>();

function normalizeClientQuery(q: string): string {
  return q.toLowerCase().trim().replace(/^@/, "").replace(/\s+/g, " ");
}

function kept(key: string): { data: WebPeopleSearchResult; at: number } | undefined {
  const hit = answers.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit;
  if (hit) answers.delete(key);
  return undefined;
}

/** One network search per query at a time, shared by every mount that asks. */
const inflight = new Map<string, { promise: Promise<void>; controller: AbortController }>();

/** Mounts watching `inflight` (a search starting or settling), for `useSyncExternalStore`. */
const inflightListeners = new Set<() => void>();
function subscribeInflight(listener: () => void) {
  inflightListeners.add(listener);
  return () => {
    inflightListeners.delete(listener);
  };
}
const notifyInflight = () => inflightListeners.forEach((listener) => listener());
const noneInflightOnServer = () => false;

function startSearch(key: string, surface: WebPeopleSurface) {
  const running = inflight.get(key);
  if (running) return running;
  const controller = new AbortController();
  spendWebSearch();
  const promise = (async () => {
    try {
      const res = await fetch(
        `/api/v2/search/web-people?q=${encodeURIComponent(key)}&surface=${encodeURIComponent(surface)}`,
        { signal: controller.signal },
      );
      const body = await res.json();
      if (!res.ok || !body?.success || !body.data) throw new Error(body?.error || `HTTP ${res.status}`);
      const data = body.data as WebPeopleSearchResult;
      captureEvent(ANALYTICS_EVENTS.webPeopleSearch.performed, {
        query: key,
        surface,
        result_count: data.people.length,
        cached: data.cached,
        provider: data.provider,
      });
      answers.set(key, { data, at: Date.now() });
    } finally {
      inflight.delete(key);
      notifyInflight();
    }
  })();
  const run = { promise, controller };
  inflight.set(key, run);
  notifyInflight();
  return run;
}

/**
 * Web-people search over `GET /api/v2/search/web-people`. Disabling it does
 * not cancel a search in flight; a new query supersedes (aborts) the previous
 * one; a kept answer shows even while disabled; the `performed` capture and
 * the budget spend happen only for a real network search, never a replay. Once
 * the session budget is spent, `limited` is true and nothing is sent.
 */
export function useWebPeopleSearch(query: string, opts: { enabled: boolean; surface: WebPeopleSurface }) {
  const normalized = normalizeClientQuery(query);
  const wanted = opts.enabled && normalized.length >= 4;
  const { surface } = opts;
  // Fetching = a search for this query is in flight (the effect below starts or joins it);
  // an error is the last failed query's, shown until a search for it runs again.
  const isFetching = useSyncExternalStore(subscribeInflight, () => inflight.has(normalized), noneInflightOnServer);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const searching = useRef<string | null>(null);

  // Unmounted: nobody is waiting for the search any more.
  useEffect(
    () => () => {
      if (searching.current) inflight.get(searching.current)?.controller.abort();
    },
    [],
  );

  useEffect(() => {
    if (searching.current && searching.current !== normalized) {
      inflight.get(searching.current)?.controller.abort();
      searching.current = null;
    }
    const hit = kept(normalized);
    const fresh = !!hit && Date.now() - hit.at < FRESH_MS;
    if (!inflight.has(normalized) && (!wanted || fresh || !hasWebSearchBudget())) return;
    const run = startSearch(normalized, surface);
    searching.current = normalized;
    let live = true;
    run.promise.then(
      () => live && setFailedKey(null),
      (e) => {
        if (!live || run.controller.signal.aborted) return;
        console.error("Web people search failed:", e);
        setFailedKey(normalized);
      },
    );
    return () => {
      live = false;
    };
  }, [normalized, wanted, surface]);

  const data = kept(normalized)?.data;
  const isError = !isFetching && failedKey === normalized;
  return { data, isFetching, isError, limited: wanted && !hasWebSearchBudget() && !data };
}

/**
 * Turn a cached web-search result into a `profiles` row (`mintWebPersonAction`, which captures
 * `nominee_created` on a real create, the chokepoint every surface inherits).
 */
export async function createNomineeFromWeb(vars: {
  search_id: string;
  person_key: string;
  force?: boolean;
  surface: string;
}): Promise<CreateFromWebData> {
  // Loaded on first use: the admin trees that mount the results (the hub's host editor, its jsdom
  // tests) never load the action's server module (`next/server`) up front.
  const { mintWebPersonAction } = await import("./actions");
  const result = await mintWebPersonAction({ searchId: vars.search_id, personKey: vars.person_key, force: vars.force, surface: vars.surface });
  if (!result.success) throw new Error(result.error);
  return result.data;
}
