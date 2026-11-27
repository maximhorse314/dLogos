"use client";

import type { ReactNode } from "react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { useLiveUnread } from "./liveUnread";

/**
 * The notification bell (production `NotificationBell`, "pill" variant). The
 * first count comes from the server; the live part — a Supabase realtime
 * channel on the viewer's `notifications` rows plus a refetch on focus, what
 * production's `useNotifications` does through SWR — is `useLiveUnread`'s,
 * shared with the phone tab bar's badge.
 */
export function LiveBell({
  initialCount,
  supabaseUserId,
  children,
}: {
  initialCount: number;
  supabaseUserId: string;
  /** The bell icon (server-rendered). */
  children: ReactNode;
}) {
  const count = useLiveUnread(initialCount, supabaseUserId);

  return (
    <SiteLink
      href="/notifications"
      aria-label={count > 0 ? `Notifications (${count} unread)` : "Notifications"}
      className="relative inline-flex items-center justify-center p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-[#3a3152] transition-colors"
      title="Notifications"
    >
      {children}
      {count > 0 && (
        <span className="absolute min-w-[18px] h-[18px] px-1 rounded-full bg-[#826BFF] text-white text-[10px] font-semibold flex items-center justify-center -top-1 -right-1">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </SiteLink>
  );
}
