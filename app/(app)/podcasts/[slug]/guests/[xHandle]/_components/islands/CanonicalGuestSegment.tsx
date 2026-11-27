"use client";

import { useEffect } from "react";

/**
 * A legacy handle URL (`/guests/sama`) was rendered in place for the nominee's
 * slug; this swaps the address bar to the slug URL without a navigation. The
 * native `history.replaceState` is synced into the App Router (Next docs:
 * "Native History API"). Search and hash are read at swap time, so a hash a
 * deep-link consumer already stripped is not brought back.
 */
export function CanonicalGuestSegment({ nomineeSlug }: { nomineeSlug: string }) {
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    const next = pathname.replace(/\/guests\/[^/]+/, `/guests/${encodeURIComponent(nomineeSlug)}`);
    if (next !== pathname) window.history.replaceState(null, "", `${next}${search}${hash}`);
  }, [nomineeSlug]);
  return null;
}
