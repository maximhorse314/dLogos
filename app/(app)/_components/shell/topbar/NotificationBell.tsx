import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { BellIcon } from "@radix-ui/react-icons";
import { LiveBell } from "../islands/LiveBell";

const ICON = "w-4 h-4 text-gray-500 dark:text-[#7e7287]";

/**
 * Production `NotificationBell` ("pill" variant), from the viewer action's unread count. Shown
 * only to a deep-logged-in viewer (one with a Supabase user id), as production: notifications
 * are addressed to `auth.users.id`.
 */
export function NotificationBell({ supabaseUserId, unread }: { supabaseUserId: string; unread: number }) {
  return (
    <LiveBell initialCount={unread} supabaseUserId={supabaseUserId}>
      <BellIcon className={ICON} />
    </LiveBell>
  );
}

/** Until the viewer is known: the bell without a badge (same box). */
export function NotificationBellFallback() {
  return (
    <SiteLink
      href="/notifications"
      aria-label="Notifications"
      className="relative inline-flex items-center justify-center p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-[#3a3152] transition-colors"
      title="Notifications"
    >
      <BellIcon className={ICON} />
    </SiteLink>
  );
}
