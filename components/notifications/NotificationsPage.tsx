import { useMemo, useState } from "react";
import e from "@/components/explore-delphi/explore.module.css";
import { useNotifications } from "@/hooks/useNotifications";
import { useNotificationActions } from "@/hooks/useNotificationActions";
import { NotificationRow } from "./NotificationRow";
import { EmptyState } from "./EmptyState";
import { NOTIFICATION_FILTERS, matchesTab, type NotificationTab } from "./notificationTreatments";
import type { NotificationRow as NotificationRowType } from "interfaces/notification";
import s from "@/app/(app)/notifications/_components/notifications.module.css";

type Bucket = "Today" | "This Week" | "This Month" | "Earlier";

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

const BUCKET_ORDER: Bucket[] = ["Today", "This Week", "This Month", "Earlier"];

/**
 * THE PAGE, in the delphi register.
 *
 * It wears `explore.module.css`'s `.root` — the same move /podcasts, /speakers
 * and /polls make — so it inherits the token set rather than approximating it,
 * and a retune of the register moves this page with the others. That file is
 * never edited; everything it does not carry lives in `notifications.module.css`.
 *
 * The page is deep-auth only and always renders inside the signed-in `AppShell`,
 * so DARK MODE IS REAL HERE, not the latent case it is on the public surfaces.
 * Every value in both stylesheets is a token for that reason.
 */
export function NotificationsPage() {
  const { notifications, unreadCount, isLoading, isLoadingMore, loadMore, nextCursor } =
    useNotifications();
  const { markAsRead, markAllAsRead } = useNotificationActions();
  const [tab, setTab] = useState<NotificationTab>("all");

  /**
   * FILTERING IS CLIENT-SIDE, over the rows already loaded, and that is a
   * deliberate v1 choice rather than an oversight: an inbox is tens of rows, the
   * server has no type filter today, and adding one would mean a second query
   * shape to keep in step with the cursor. It is stated plainly because it has a
   * visible consequence — a tab filters what has been LOADED, so "Show more"
   * belongs to the whole inbox, not to the tab.
   */
  const visible = useMemo(
    () => notifications.filter((n) => matchesTab(n.type, tab)),
    [notifications, tab],
  );

  const grouped = useMemo(() => {
    const now = new Date();
    const map = new Map<Bucket, NotificationRowType[]>();
    for (const n of visible) {
      const bucket = bucketOf(new Date(n.created_at), now);
      const arr = map.get(bucket) ?? [];
      arr.push(n);
      map.set(bucket, arr);
    }
    return BUCKET_ORDER.filter((b) => (map.get(b)?.length ?? 0) > 0).map(
      (b) => [b, map.get(b) as NotificationRowType[]] as const,
    );
  }, [visible]);

  const onRowClick = (n: NotificationRowType) => {
    if (!n.read) void markAsRead(n.id);
  };

  const isEmpty = notifications.length === 0;

  return (
    <div className={`${e.root} ${s.page}`}>
      <div className={s.shell}>
        <header className={s.head}>
          <h1 className={s.title}>
            Notifications
            {unreadCount > 0 && (
              <span className={s.unreadPill}>{unreadCount} unread</span>
            )}
          </h1>
          <button
            type="button"
            onClick={() => {
              void markAllAsRead();
            }}
            disabled={unreadCount === 0}
            className={s.markAll}
          >
            Mark all as read
          </button>
        </header>

        {/*
         * A GROUP OF TOGGLES, not a tablist. `role="tab"` promises arrow-key
         * navigation and an owned `tabpanel`, and this row has neither: the list
         * below is one region the filter narrows, not a panel per tab. Claiming
         * the pattern without implementing it is worse for a screen reader than
         * plain buttons that say whether they are pressed.
         */}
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

        {isLoading && isEmpty ? (
          <p className={s.status}>Loading your notifications.</p>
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
                      <NotificationRow notification={n} onClick={onRowClick} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}

            {/*
             * A tab with nothing in it says so. It is a different statement from
             * the empty inbox: there ARE notifications, none of them are this
             * kind, and the reader needs to know which of the two they are
             * looking at.
             */}
            {visible.length === 0 && (
              <p className={s.emptyFiltered}>Nothing here yet under this filter.</p>
            )}

            {nextCursor && (
              <button
                type="button"
                className={s.more}
                onClick={() => {
                  void loadMore().catch(() => undefined);
                }}
                disabled={isLoadingMore}
              >
                {isLoadingMore ? "Loading" : "Show older"}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default NotificationsPage;
