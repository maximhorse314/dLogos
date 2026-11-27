"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthState } from "@/hooks/useAuthState";
import type { NotificationRow as NotificationRowType } from "@/interfaces/notification";
import {
  NOTIFICATION_FILTERS,
  matchesTab,
  type NotificationTab,
} from "@/lib/notifications/notificationTreatments";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import s from "./notifications.module.css";
import { fetchInboxPage, patchAllRead, patchNotificationRead, startInboxLive, type InboxPage } from "../_lib/inboxApi";
import { NotificationRow } from "./NotificationRow";
import { EmptyState } from "./EmptyState";

type Bucket = "Today" | "This Week" | "This Month" | "Earlier";
const BUCKET_ORDER: Bucket[] = ["Today", "This Week", "This Month", "Earlier"];
const DAY_MS = 24 * 60 * 60 * 1000;

function bucketOf(created: Date, now: Date): Bucket {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  if (created >= startOfToday) return "Today";
  const sevenDaysAgo = new Date(now.getTime() - 7 * DAY_MS);
  if (created >= sevenDaysAgo) return "This Week";
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  if (created >= startOfMonth) return "This Month";
  return "Earlier";
}

function groupRows(rows: NotificationRowType[], now: Date): Array<readonly [Bucket, NotificationRowType[]]> {
  const map = new Map<Bucket, NotificationRowType[]>();
  for (const n of rows) {
    const bucket = bucketOf(new Date(n.created_at), now);
    const arr = map.get(bucket) ?? [];
    arr.push(n);
    map.set(bucket, arr);
  }
  return BUCKET_ORDER.filter((b) => (map.get(b)?.length ?? 0) > 0).map((b) => [b, map.get(b) as NotificationRowType[]] as const);
}

/** The loaded inbox, plus the instant it was read (the buckets' "now"). */
interface Loaded {
  page: InboxPage;
  at: number;
}

/**
 * The inbox — a copy of `components/notifications/NotificationsPage.tsx` with
 * its SWR hooks (`useNotifications`, `useNotificationActions`) replaced by the
 * same calls made directly (`_lib/inboxApi.ts`): the first page on mount,
 * "Show older" appended to the one list, realtime + focus refetches that reset
 * to page one, and optimistic mark-read / mark-all reconciled by a refetch on
 * failure — the Pages hooks' behaviour, without a client cache library.
 *
 * The first page comes with the view (`loadNotificationsInbox`: the rows, their assets and the unread
 * count, read with the fan's own token), so the inbox renders whole the moment it mounts; realtime,
 * focus and "Show older" read again here. Filtering stays client-side over the loaded rows, as the
 * Pages page decided.
 */
export function NotificationsInbox({
  supabaseUserId,
  initialPage,
}: {
  supabaseUserId: string;
  /** The first page, or null when the view's read failed (the retry line). */
  initialPage: InboxPage | null;
}) {
  const router = useRouter();
  const { userInfo, isLoaded } = useAuthState();
  const [loaded, setLoaded] = useState<Loaded | null>(() => (initialPage ? { page: initialPage, at: Date.now() } : null));
  const [unreadCount, setUnreadCount] = useState(initialPage?.unread_count ?? 0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [tab, setTab] = useState<NotificationTab>("all");
  const loadingMoreRef = useRef(false);

  // The Pages route's own gate (a deep session in this browser), kept beside the
  // server's cookie gate: the two can disagree after a sign-out in another tab.
  const isDeepLoggedIn = Boolean(userInfo?.supabase_user_id);
  useEffect(() => {
    if (isLoaded && !isDeepLoggedIn) router.replace("/");
  }, [isLoaded, isDeepLoggedIn, router]);

  const refetchRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | undefined;

    const refetch = () => {
      fetchInboxPage(null)
        .then((page) => {
          if (cancelled) return;
          setLoaded({ page, at: Date.now() });
          setUnreadCount(page.unread_count ?? 0);
        })
        .catch((error) => {
          // A failed refresh keeps the rows shown; with none yet, the error line and its retry stay.
          console.error("[notifications] inbox read failed", error);
        });
    };
    refetchRef.current = refetch;
    void startInboxLive(supabaseUserId, refetch).then((dispose) => {
      if (cancelled) dispose();
      else stop = dispose;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [supabaseUserId]);

  const notifications = loaded?.page.notifications ?? [];
  const nextCursor = loaded?.page.next_cursor ?? null;
  const visible = notifications.filter((n) => matchesTab(n.type, tab));
  const grouped = loaded ? groupRows(visible, new Date(loaded.at)) : [];
  const isEmpty = notifications.length === 0;

  const markAsRead = (id: number) => {
    const wasUnread = notifications.some((n) => n.id === id && !n.read);
    if (!wasUnread) return;
    const readAt = new Date().toISOString();
    setLoaded((current) =>
      current
        ? {
            ...current,
            page: {
              ...current.page,
              notifications: current.page.notifications.map((n) => (n.id === id ? { ...n, read: true, read_at: readAt } : n)),
            },
          }
        : current,
    );
    setUnreadCount((count) => Math.max(0, count - 1));
    patchNotificationRead(id).catch((error) => {
      console.error("[notifications] mark-as-read failed", error);
      toastError("Couldn't mark that as read. Please try again.");
      refetchRef.current();
    });
  };

  const markAllAsRead = () => {
    const readAt = new Date().toISOString();
    setLoaded((current) =>
      current
        ? {
            ...current,
            page: {
              ...current.page,
              notifications: current.page.notifications.map((n) => (n.read ? n : { ...n, read: true, read_at: readAt })),
            },
          }
        : current,
    );
    setUnreadCount(0);
    patchAllRead().catch((error) => {
      console.error("[notifications] mark-all-read failed", error);
      toastError("Couldn't mark everything as read. Please try again.");
      refetchRef.current();
    });
  };

  const loadMore = async () => {
    if (!nextCursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const next = await fetchInboxPage(nextCursor);
      setLoaded((current) => {
        if (!current) return current;
        // The cursor is exclusive, but a duplicate id would duplicate a React key.
        const seen = new Set(current.page.notifications.map((n) => n.id));
        const fresh = next.notifications.filter((n) => !seen.has(n.id));
        return {
          ...current,
          page: {
            notifications: [...current.page.notifications, ...fresh],
            // `unread_count` is a first-page figure for the whole inbox; keep it.
            unread_count: current.page.unread_count,
            next_cursor: next.next_cursor,
          },
        };
      });
    } catch (error) {
      console.error("[notifications] could not load more", error);
      toastError("Couldn't load older notifications. Please try again.");
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  };

  return (
    <div className={s.inbox} {...skeletonTarget("notifications-inbox")}>
      <header className={s.head}>
        <h1 className={s.title}>
          Notifications
          {unreadCount > 0 && <span className={s.unreadPill}>{unreadCount} unread</span>}
        </h1>
        <button type="button" onClick={markAllAsRead} disabled={unreadCount === 0} className={s.markAll}>
          Mark all as read
        </button>
      </header>

      {/* A group of toggles, not a tablist: the list is one region the filter narrows. */}
      {!isEmpty && (
        <div className={s.filters} role="group" aria-label="Filter notifications">
          {NOTIFICATION_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={tab === f.key}
              onClick={() => setTab(f.key)}
              className={`${s.fpill} ${tab === f.key ? s.fpillOn : ""}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* Nothing loaded only when the first read failed: the line stays until a retry answers. */}
      {!loaded ? (
        <p className={s.status} role="alert">
          We couldn&apos;t load your notifications.{" "}
          <button type="button" className={s.retry} onClick={() => refetchRef.current()}>
            Try again
          </button>
        </p>
      ) : isEmpty ? (
        <EmptyState />
      ) : (
        <>
          {grouped.map(([bucket, items]) => (
            <section key={bucket}>
              <h2 className={s.bucket}>{bucket}</h2>
              <ul className={s.list}>
                {items.map((n) => (
                  <li key={n.id}>
                    <NotificationRow notification={n} now={loaded.at} onClick={(row) => markAsRead(row.id)} />
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {visible.length === 0 && <p className={s.emptyFiltered}>Nothing here yet under this filter.</p>}

          {nextCursor && (
            <button type="button" className={s.more} onClick={() => void loadMore()} disabled={isLoadingMore}>
              {isLoadingMore ? "Loading" : "Show older"}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** A failed write or page load, said out loud (the row state is rolled back by the refetch). */
function toastError(message: string) {
  void import("sonner").then(({ toast }) => toast.error(message));
}
