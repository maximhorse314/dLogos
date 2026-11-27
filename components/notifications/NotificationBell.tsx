import Link from "next/link";
import { BellIcon } from "@radix-ui/react-icons";
import { useNotifications } from "@/hooks/useNotifications";
import { useAuthState } from "@/hooks/useAuthState";
import { cn } from "utils/utils";

interface Props {
  className?: string;
  /**
   * `default` — a 36×36 round button that hovers gray. Stand-alone use.
   * `pill`    — sized to nest inside a pill-group of icon buttons (Help /
   *             Theme / Bell) in the topnav. Padding + icon size + hover
   *             color match the surrounding pill buttons.
   */
  variant?: "default" | "pill";
}

export function NotificationBell({ className, variant = "default" }: Props) {
  const { userInfo } = useAuthState();
  const isDeepLoggedIn = Boolean(userInfo?.supabase_user_id);
  const { unreadCount } = useNotifications();

  if (!isDeepLoggedIn) return null;

  const wrapperClass =
    variant === "pill"
      ? "relative inline-flex items-center justify-center p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-[#3a3152] transition-colors"
      : "relative inline-flex items-center justify-center w-9 h-9 rounded-full hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors";

  const iconClass =
    variant === "pill"
      ? "w-4 h-4 text-gray-500 dark:text-[#7e7287]"
      : "w-5 h-5 text-gray-700 dark:text-gray-300";

  const badgeOffset =
    variant === "pill"
      ? "-top-1 -right-1"
      : "-top-0.5 -right-0.5";

  return (
    <Link
      href="/notifications"
      aria-label={
        unreadCount > 0
          ? `Notifications (${unreadCount} unread)`
          : "Notifications"
      }
      className={cn(wrapperClass, className)}
      title="Notifications"
    >
      <BellIcon className={iconClass} />
      {unreadCount > 0 && (
        <span
          suppressHydrationWarning
          className={cn(
            "absolute min-w-[18px] h-[18px] px-1",
            "rounded-full bg-[#826BFF] text-white text-[10px] font-semibold",
            "flex items-center justify-center",
            badgeOffset,
          )}
        >
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </Link>
  );
}

export default NotificationBell;
