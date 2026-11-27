"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Renders the page again every `everyMs` while the tab is visible (`router.refresh()`: the page's viewer
 * hole reads the responses again on the server), so the host's list fills in during the panel without a
 * reload. A hidden tab skips its tick; coming back refreshes at once.
 */
export function AutoRefresh({ everyMs }: { everyMs: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => {
      if (!document.hidden) router.refresh();
    };
    const id = window.setInterval(tick, everyMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [everyMs, router]);
  return null;
}
