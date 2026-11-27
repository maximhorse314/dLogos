"use client";

import { useLinkStatus } from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * Whether a tapped link is still waiting for its page. Every `SiteLink` renders a
 * `LinkPendingReporter` inside its `<Link>`; `NavigationProgress` (the shell's top bar) reads
 * the store. Only the last tapped link counts, as in Next: a link that stops pending clears the
 * store only if it is still the one that set it.
 */
let pendingLink: object | null = null;
const listeners = new Set<() => void>();

function setPendingLink(next: object | null) {
  if (next === pendingLink) return;
  pendingLink = next;
  listeners.forEach((notify) => notify());
}

export function reportLinkPending(link: object, pending: boolean) {
  if (pending) setPendingLink(link);
  else if (pendingLink === link) setPendingLink(null);
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

const isPending = () => pendingLink !== null;
const notPending = () => false;

export function useLinkPending(): boolean {
  return useSyncExternalStore(subscribe, isPending, notPending);
}

/** Renders nothing; must sit inside a `next/link` `<Link>` (`useLinkStatus` reads its context). */
export function LinkPendingReporter() {
  const { pending } = useLinkStatus();
  const [self] = useState(() => ({}));
  useEffect(() => {
    reportLinkPending(self, pending);
    return () => reportLinkPending(self, false);
  }, [self, pending]);
  return null;
}
