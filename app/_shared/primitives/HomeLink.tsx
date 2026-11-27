"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { readAuthHint } from "@/utils/authHint";
import { VIEWER_REFRESH_EVENT } from "../lib/viewer/refresh";
import { LinkPendingReporter } from "./linkPending";

/**
 * Re-read on a sign-in or sign-out (`refreshViewer`, fired after the response set or cleared the
 * hint) and when the shell corrects a stale frame (`html[data-auth]`).
 */
function subscribe(onChange: () => void) {
  const frame = new MutationObserver(onChange);
  frame.observe(document.documentElement, { attributes: true, attributeFilter: ["data-auth"] });
  window.addEventListener(VIEWER_REFRESH_EVENT, onChange);
  return () => {
    frame.disconnect();
    window.removeEventListener(VIEWER_REFRESH_EVENT, onChange);
  };
}

/** Unknown in the static HTML and while it hydrates; the hint once the browser can read it. */
const serverSnapshot = () => null;

/**
 * A link to the site's home: `/` (the landing) signed out, `/home` (the dashboard) signed in
 * (docs/playbooks/caching.md §3, §7). `proxy.ts` sends a signed-in `/` to `/home`, so a signed-in
 * prefetch of `/` would follow two redirects and, right after a sign-in, ask `/home` for the
 * landing's page segment, which it has not (a 404). Until hydration the link is `/` and does not
 * prefetch; then it follows the hint. `/home` is a viewer page: never prefetched.
 */
export function HomeLink({
  prefetch,
  scroll,
  children,
  ...rest
}: Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  /** Whether `/` prefetches for a signed-out visitor (`SiteLink`'s rule for the landing). */
  prefetch: boolean;
  scroll?: boolean;
  ref?: React.Ref<HTMLAnchorElement>;
}) {
  const signedIn = useSyncExternalStore(subscribe, readAuthHint, serverSnapshot);
  return (
    <Link href={signedIn ? "/home" : "/"} prefetch={signedIn === false && prefetch ? null : false} scroll={scroll} {...rest}>
      {children}
      <LinkPendingReporter />
    </Link>
  );
}
