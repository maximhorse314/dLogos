// Admin-only (the hub's Podcast Hosts review): a typeahead over the kept GET route, without a client
// data library. Typeaheads stay HTTP (Server Actions are POST, serial and uncacheable).
import { useEffect, useState } from "react";
import type { Profile } from "@/interfaces/petition";

const normalize = (q: string) => q.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * dLogos speaker search, the same request the Cmd+K overlay makes: GET /api/v2/profiles/search
 * (Elasticsearch, database fallback), `x_handle` for an "@…" query and `name` otherwise. Debounced
 * 300 ms; from 2 characters; a superseded request is aborted; the previous answer stays on screen
 * while the next one loads; a failed search keeps the last answer (`error` says so).
 */
export function useSpeakerSearch(query: string, opts: { limit?: number } = {}) {
  const limit = opts.limit ?? 8;
  const q = normalize(query);
  // `for` is the query the answer (or the failure) belongs to: a query it does not match is in flight.
  const [state, setState] = useState<{ for: string; data: Profile[] | undefined; error: unknown }>({ for: "", data: undefined, error: undefined });
  const searchable = q.replace(/^@/, "").length >= 2;

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        params.append(q.startsWith("@") ? "x_handle" : "name", q);
        params.append("limit", String(limit));
        const res = await fetch(`/api/v2/profiles/search?${params.toString()}`, { signal: controller.signal });
        const body = await res.json();
        if (!res.ok || !body?.success) throw new Error(body?.error || `HTTP ${res.status}`);
        setState({ for: q, data: Array.isArray(body.data) ? (body.data as Profile[]) : [], error: undefined });
      } catch (error) {
        if (!controller.signal.aborted) setState((prev) => ({ for: q, data: prev.data, error }));
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, limit, searchable]);

  return { data: state.data, isFetching: searchable && state.for !== q, isError: state.for === q && !!state.error };
}
