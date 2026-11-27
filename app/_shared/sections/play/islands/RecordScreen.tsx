"use client";

import { useEffect } from "react";
import { recordScreen } from "@/lib/navigation/lastScreen";

/**
 * Records this page as the last screen (`lib/navigation/lastScreen`), as the Pages `_app` does for
 * every page, so /spin and /swipe, opened from a page's own Spin or Swipe, close back to it.
 * Renders nothing.
 */
export function RecordScreen() {
  useEffect(() => recordScreen(window.location.pathname + window.location.search), []);
  return null;
}
