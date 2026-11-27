// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { useSupabaseClient } from "@supabase/auth-helpers-react";
import { useAuthState } from "@/hooks/useAuthState";
import { getFEAccessToken } from "@/utils/auth";
import type { NotificationRow } from "interfaces/notification";

const ENDPOINT = "/api/v2/notifications";

interface ListResponse {
  success: boolean;
  data: {
    notifications: NotificationRow[];
    unread_count: number | null;
    next_cursor: string | null;
  };
}

const fetcher = async (url: string): Promise<ListResponse["data"]> => {
  const token = await getFEAccessToken().catch(() => null);
  const res = await fetch(url, {
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) throw new Error(`Notifications fetch failed: ${res.status}`);
  const body: ListResponse = await res.json();
  if (!body.success) throw new Error("Notifications fetch returned error");
  return body.data;
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useNotifications() {
  const { userInfo } = useAuthState();
  const supabase = useSupabaseClient();
  const supabaseUserId = userInfo?.supabase_user_id ?? null;

  const { data, error, isLoading, mutate } = useSWR(
    supabaseUserId ? ENDPOINT : null,
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    },
  );

  // Debounced revalidation so a milestone burst (signed + milestone for the
  // triggering signer) collapses to a single refetch.
  const pendingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debouncedMutate = useMemo(
    () => () => {
      if (pendingRef.current) clearTimeout(pendingRef.current);
      pendingRef.current = setTimeout(() => {
        pendingRef.current = null;
        void mutate();
      }, 250);
    },
    [mutate],
  );

  useEffect(() => {
    if (!supabaseUserId) return;
    const channel = supabase
      .channel(`notifications:${supabaseUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `to=eq.${supabaseUserId}`,
        },
        () => debouncedMutate(),
      )
      .subscribe();

    return () => {
      if (pendingRef.current) {
        clearTimeout(pendingRef.current);
        pendingRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [supabase, supabaseUserId, debouncedMutate]);

  /**
   * PAGINATION, WHICH THE SERVER HAS ALWAYS SUPPORTED AND NOBODY CONSUMED.
   *
   * The route pages properly (`limit`, `cursor`, a peeked `next_cursor`) and
   * this hook has returned `nextCursor` since v1 — with zero readers. The page
   * showed the newest 50 and stopped, silently: no "load more", no message, no
   * way to tell a full inbox from a truncated one.
   *
   * THE NEXT PAGE IS APPENDED INTO THE SWR CACHE UNDER THE SAME KEY rather than
   * held in local state, and that is the whole trick. `useNotificationActions`
   * does its optimistic mark-read by mutating exactly this key; rows kept beside
   * it would be rows that "Mark all as read" visibly skips. Appending keeps one
   * list, so every existing optimistic path covers page two for free.
   *
   * A later background revalidation resets to page one, and that is fine and
   * self-healing: the button comes back. Switching to `useSWRInfinite` would
   * change the cache key shape and break the actions, for no gain here.
   */
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const cursorRef = useRef<string | null>(null);
  cursorRef.current = data?.next_cursor ?? null;

  const loadMore = useCallback(async () => {
    const cursor = cursorRef.current;
    if (!cursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const next = await fetcher(`${ENDPOINT}?cursor=${encodeURIComponent(cursor)}`);
      await mutate(
        (current) => {
          if (!current) return current;
          // Dedupe by id: the cursor is exclusive so pages cannot overlap, but a
          // row appearing twice would give React duplicate keys, and that is a
          // worse failure than a wasted comparison.
          const seen = new Set(current.notifications.map((n) => n.id));
          const fresh = next.notifications.filter((n) => !seen.has(n.id));
          return {
            notifications: [...current.notifications, ...fresh],
            // `unread_count` is only computed on the first page, so the next
            // page reports null. Keeping the first page's count is right: it was
            // a count of the whole inbox, not of the rows on screen.
            unread_count: current.unread_count,
            next_cursor: next.next_cursor,
          };
        },
        { revalidate: false },
      );
    } catch (err) {
      console.error("[notifications] could not load more", err);
      throw err;
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [mutate]);

  return {
    notifications: data?.notifications ?? [],
    unreadCount: data?.unread_count ?? 0,
    nextCursor: data?.next_cursor ?? null,
    isLoading,
    isLoadingMore,
    loadMore,
    error,
    refresh: mutate,
  };
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export default useNotifications;
