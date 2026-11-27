import type { Envelope } from "@/types/api";
import type { InboxPage } from "@/services/notifications";
import { fanAccessToken } from "@/app/_shared/lib/fanAccessToken";
import { loadInboxPage, markInboxAllRead, markInboxRowRead } from "./inboxActions";

export type { InboxPage };

/**
 * The inbox's three calls, each a Server Action over `services/notifications` (`./inboxActions`):
 * the list, one row read, all rows read. Each sends the fan's Supabase access token, which the
 * action verifies: the server's identity cookie is not that proof (docs/routes/account-pages.md,
 * "Why the inbox is read with the fan's token"), read fresh per call (`fanAccessToken`). A failed
 * envelope throws, so the inbox's catch paths (error line, toast, refetch) run as before.
 */

async function settled<T>(call: Promise<Envelope<T>>, what: string): Promise<T> {
  const result = await call;
  if (!result.success) throw new Error(`${what} failed: ${result.error}`);
  return result.data;
}

export async function fetchInboxPage(cursor: string | null): Promise<InboxPage> {
  return settled(loadInboxPage(await fanAccessToken(), cursor), "Notifications read");
}

export async function patchNotificationRead(id: number): Promise<void> {
  await settled(markInboxRowRead(await fanAccessToken(), id), "Mark as read");
}

export async function patchAllRead(): Promise<void> {
  await settled(markInboxAllRead(await fanAccessToken()), "Mark all read");
}

/**
 * Realtime, as `useNotifications`: a Supabase channel on the fan's rows, a
 * 250 ms debounce so a milestone burst is one refetch, and a refetch on window
 * focus (SWR's `revalidateOnFocus`). Its own channel name, so removing it
 * never tears down the shell bell's `notifications:<id>` channel.
 */
export async function startInboxLive(supabaseUserId: string, onChange: () => void): Promise<() => void> {
  const { frontendAuthService } = await import("@/services/frontendAuthService");
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onChange();
    }, 250);
  };
  const supabase = frontendAuthService.getClient();
  const channel = supabase
    .channel(`notifications-inbox:${supabaseUserId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "notifications", filter: `to=eq.${supabaseUserId}` },
      schedule,
    )
    .subscribe();
  window.addEventListener("focus", schedule);
  return () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener("focus", schedule);
    void supabase.removeChannel(channel);
  };
}
