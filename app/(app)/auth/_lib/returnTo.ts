/**
 * Where an OAuth callback sends the visitor, as the Pages callbacks decided it.
 *
 * `returnTo` is written to localStorage by whoever started the OAuth dance
 * (`useTwitter`, `useGoogle`, the nomination page's vote form) as
 * `location.pathname + location.search`, so on an App Router page it already
 * carries the prefix. It is a DESTRUCTIVE read: taken once and cleared, which
 * is why each callback guards against its effect running twice.
 */

import { AUTH_PARAM } from "@/app/_shared/onboarding/trigger";

const KEY = "returnTo";

/** Reads and clears the stored return path, or `fallback` when there is none. */
export function takeReturnTo(fallback: string): string {
  const stored = localStorage.getItem(KEY) || fallback;
  localStorage.removeItem(KEY);
  return stored;
}

/**
 * `returnTo` as path + query, with `?auth=<method>` set when a method is given —
 * the onboarding trigger (`app/_shared/onboarding/trigger.ts`): an `(app)` page
 * opens onboarding on it, the nominate flow carries it to its exits. Built as the
 * Pages callbacks built it (`url.pathname + url.search`), so a hash is dropped.
 */
export function withAuthParam(returnTo: string, method: "x" | "google" | null, origin: string): string {
  const url = new URL(returnTo, origin);
  if (method) url.searchParams.set(AUTH_PARAM, method);
  return url.pathname + url.search;
}

/**
 * Leaves the callback with a FULL navigation, replacing the callback's history
 * entry as the Pages callbacks' `router.replace` did (Back must never land on a
 * callback that has already spent its `returnTo`).
 *
 * Full, not soft: the site chrome is a layout the App Router keeps across soft
 * navigations, and it was rendered signed-out (the session did not exist yet
 * when this page's request was served). A document load renders the
 * destination, its chrome and the signed-in shell's onboarding launcher with
 * the identity cookie `/api/v2/auth` just set.
 */
export function leaveCallback(href: string, mode: "replace" | "push" = "replace"): void {
  if (mode === "push") window.location.assign(href);
  else window.location.replace(href);
}
