import { useEffect, useState } from "react";

/**
 * The viewer's live unread count, shared by every badge that shows it (the top bar's bell, the
 * phone tab bar), so a tab opens one realtime channel however many badges are mounted. The
 * channel (`notificationsLive`) is imported only once the browser is idle, so neither supabase-js
 * nor the channel is in the initial chunk; it stops with the last badge.
 */

type Live = { userId: string; listeners: Set<(count: number) => void>; last: number | null; stop: () => void };

let live: Live | null = null;

function join(userId: string, onCount: (count: number) => void): () => void {
  if (live && live.userId !== userId) {
    live.stop();
    live = null;
  }
  if (!live) {
    let cancelled = false;
    let stopChannel: (() => void) | undefined;
    const entry: Live = { userId, listeners: new Set(), last: null, stop: () => {} };
    const start = () => {
      void import("./notificationsLive").then((m) => {
        if (cancelled) return;
        stopChannel = m.startNotificationsLive(userId, (count) => {
          entry.last = count;
          entry.listeners.forEach((listener) => listener(count));
        });
      });
    };
    // Safari has no requestIdleCallback.
    const hasIdle = typeof window.requestIdleCallback === "function";
    const handle = hasIdle ? window.requestIdleCallback(start, { timeout: 5000 }) : window.setTimeout(start, 1500);
    entry.stop = () => {
      cancelled = true;
      if (hasIdle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
      stopChannel?.();
    };
    live = entry;
  }
  const entry = live;
  entry.listeners.add(onCount);
  // A badge mounted after the channel has spoken starts from its latest count.
  if (entry.last !== null) onCount(entry.last);
  return () => {
    entry.listeners.delete(onCount);
    if (entry.listeners.size > 0) return;
    entry.stop();
    if (live === entry) live = null;
  };
}

/** The unread count: the server's first, then the live channel's. */
export function useLiveUnread(initialCount: number, supabaseUserId: string): number {
  const [count, setCount] = useState(initialCount);

  // A server re-render (router.refresh) brings a fresh count; a soft navigation
  // keeps the shell, so between those the live channel keeps it current.
  const [serverCount, setServerCount] = useState(initialCount);
  if (initialCount !== serverCount) {
    setServerCount(initialCount);
    setCount(initialCount);
  }

  useEffect(() => join(supabaseUserId, setCount), [supabaseUserId]);

  return count;
}
