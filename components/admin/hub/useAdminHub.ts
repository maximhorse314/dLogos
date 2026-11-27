// components/admin/hub/useAdminHub.ts
"use client";
import { useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { sectionFromQuery } from "./logic";
import type { HubSectionId } from "./types";

/**
 * Open/section state lives in the URL (?hub=<section>) so a link lands on
 * the right section (spec D1). Written with `history.replaceState`, which the
 * App Router keeps `useSearchParams` in step with: no navigation, no data
 * refetch, no history entry per click. The rest of the address, including the
 * page's own `#hash` deep links, is kept as it is, so nothing re-scrolls.
 */
export function useAdminHub() {
  const searchParams = useSearchParams();
  const section = sectionFromQuery({ hub: searchParams?.get("hub") ?? undefined });
  const open = section !== null;

  const write = useCallback((next: HubSectionId | null) => {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("hub", next);
    else url.searchParams.delete("hub");
    // `null`, not `window.history.state`: a state carrying Next's own `__NA` flag is passed through
    // without updating `useSearchParams`, so the hub never opened (Next copies its state itself).
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, []);

  const openHub = useCallback((s: HubSectionId = "overview") => write(s), [write]);
  const closeHub = useCallback(() => write(null), [write]);
  const setSection = useCallback((s: HubSectionId) => write(s), [write]);

  return { open, section: section ?? "overview", openHub, closeHub, setSection };
}
