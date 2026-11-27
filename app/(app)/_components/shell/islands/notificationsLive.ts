import { frontendAuthService } from "@/services/frontendAuthService";
import { getFEAccessToken } from "@/utils/auth";

/**
 * The bell's live updates, loaded after idle by `LiveBell`. Same channel,
 * filter and 250ms debounce as `hooks/useNotifications`; on a change it
 * re-reads only the unread count (`limit=1` — the route computes the count on
 * any first page) instead of production's 50 enriched rows.
 */
export function startNotificationsLive(supabaseUserId: string, onCount: (count: number) => void): () => void {
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const refetch = async () => {
    try {
      const token = await getFEAccessToken().catch(() => null);
      const res = await fetch("/api/v2/notifications?limit=1", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) return;
      const body = await res.json();
      if (!disposed && body?.success) onCount(body.data?.unread_count ?? 0);
    } catch (error) {
      console.error("[shell] notifications refetch failed", error);
    }
  };

  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void refetch();
    }, 250);
  };

  const supabase = frontendAuthService.getClient();
  const channel = supabase
    .channel(`notifications:${supabaseUserId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "notifications", filter: `to=eq.${supabaseUserId}` },
      schedule,
    )
    .subscribe();

  // SWR's revalidateOnFocus, which production's bell also had.
  window.addEventListener("focus", schedule);

  return () => {
    disposed = true;
    if (timer) clearTimeout(timer);
    window.removeEventListener("focus", schedule);
    void supabase.removeChannel(channel);
  };
}
