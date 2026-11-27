// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useCallback } from "react";
import { mutate as globalMutate } from "swr";
import { getFEAccessToken } from "@/utils/auth";
import type { NotificationRow } from "interfaces/notification";

const ENDPOINT = "/api/v2/notifications";

interface ListData {
  notifications: NotificationRow[];
  unread_count: number | null;
  next_cursor: string | null;
}

async function authHeaders(): Promise<HeadersInit> {
  const token = await getFEAccessToken().catch(() => null);
  const base: HeadersInit = { "Content-Type": "application/json" };
  return token ? { ...base, Authorization: `Bearer ${token}` } : base;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useNotificationActions() {
  const markAsRead = useCallback(async (id: number) => {
    await globalMutate(
      ENDPOINT,
      (current: ListData | undefined) => {
        if (!current) return current;
        const wasUnread = current.notifications.some(
          (n) => n.id === id && !n.read,
        );
        const notifications = current.notifications.map((n) =>
          n.id === id && !n.read
            ? { ...n, read: true, read_at: new Date().toISOString() }
            : n,
        );
        return {
          ...current,
          notifications,
          unread_count:
            current.unread_count !== null && wasUnread
              ? Math.max(0, current.unread_count - 1)
              : current.unread_count,
        };
      },
      { revalidate: false },
    );

    try {
      const res = await fetch(`${ENDPOINT}/${id}`, {
        method: "PATCH",
        credentials: "include",
        headers: await authHeaders(),
        body: JSON.stringify({ read: true }),
      });
      if (!res.ok) throw new Error(`mark-as-read failed: ${res.status}`);
    } catch (err) {
      // Reconcile with server on failure.
      await globalMutate(ENDPOINT);
      throw err;
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    await globalMutate(
      ENDPOINT,
      (current: ListData | undefined) => {
        if (!current) return current;
        return {
          ...current,
          notifications: current.notifications.map((n) =>
            n.read ? n : { ...n, read: true, read_at: new Date().toISOString() },
          ),
          unread_count: 0,
        };
      },
      { revalidate: false },
    );

    try {
      const res = await fetch(ENDPOINT, {
        method: "PATCH",
        credentials: "include",
        headers: await authHeaders(),
        body: JSON.stringify({ intent: "mark_all_read" }),
      });
      if (!res.ok) throw new Error(`mark-all-read failed: ${res.status}`);
    } catch (err) {
      await globalMutate(ENDPOINT);
      throw err;
    }
  }, []);

  return { markAsRead, markAllAsRead };
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export default useNotificationActions;
