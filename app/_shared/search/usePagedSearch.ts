import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

/** What a parent can do to a search field it holds a ref to. */
export interface SearchFieldRef {
  clearSearch: () => void;
}

interface PagedSearchOptions<T> {
  /** Shortest trimmed query that searches. */
  minLength: number;
  /** The GET URL for a query and a 1-based page. */
  url: (query: string, page: number) => string;
  /** The rows in a response, or null when the response carries none. */
  rows: (json: unknown) => T[] | null;
  pageSize: number;
  /** User-facing line when the first page fails. */
  failure: string;
  ref?: Ref<SearchFieldRef>;
}

/**
 * The debounced, paged type-ahead behind `PodcastSearch` and `SpeakerSearch`
 * (production's `components/PodcastSearch` / `components/KOLSearch`, which each
 * carried this logic): 300ms debounce, page 1 on every new query, "Load more"
 * while a full page came back, close on an outside click, clear through a ref.
 */
export function usePagedSearch<T>({ minLength, url, rows, pageSize, failure, ref }: PagedSearchOptions<T>) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const clear = useCallback(() => {
    setQuery("");
    setOpen(false);
    setResults([]);
    setError(null);
    setPage(1);
    setHasMore(false);
  }, []);

  useImperativeHandle(ref, () => ({ clearSearch: clear }), [clear]);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const q = query.trim();
    if (q && q.length >= minLength) {
      timer.current = setTimeout(async () => {
        setLoading(true);
        setError(null);
        setPage(1);
        try {
          const res = await fetch(url(q, 1));
          const found = rows(await res.json());
          setResults(found ?? []);
          setHasMore(!!found && found.length === pageSize);
          setOpen(true);
        } catch (err) {
          console.error(`${failure}:`, err);
          setError(failure);
          setResults([]);
        } finally {
          setLoading(false);
        }
      }, 300);
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // `url`/`rows` are the caller's fixed module-level functions.
  }, [query, minLength, pageSize, failure]);

  const loadMore = useCallback(async () => {
    const q = query.trim();
    if (loadingMore || !q) return;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const res = await fetch(url(q, next));
      const more = rows(await res.json()) ?? [];
      setResults((prev) => [...prev, ...more]);
      setPage(next);
      setHasMore(more.length === pageSize);
    } catch (err) {
      console.error("Error loading more results:", err);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, query, page, pageSize]);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  /** A row was picked: clear the field (and any pending search) and hand the row back. */
  const select = (row: T) => {
    if (timer.current) clearTimeout(timer.current);
    setQuery("");
    setOpen(false);
    setResults([]);
    return row;
  };

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setQuery(next);
    // Too short to search: drop what the last query found.
    if (next.trim().length < minLength) {
      setResults([]);
      setOpen(false);
      setHasMore(false);
    }
  };

  return { query, onChange, open, results, loading, error, hasMore, loadingMore, loadMore, select, rootRef };
}
