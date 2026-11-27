"use client";

import { useRouter } from "next/navigation";
import { SiteLink } from "../../../primitives/SiteLink";
import { readNavDepth } from "./navDepth";

/**
 * The section navs' back arrow (podcast, episode, speaker profile, nomination).
 * Restores PR 2264 (QA-10) on the App Router copies: a plain left click goes
 * back through history when this tab has an in-app page behind it, so
 * /explore -> podcast -> Back lands on /explore, not the list page.
 *
 * It stays a real link to `href` (right-click, middle-click, ctrl/cmd-click and
 * no-JS all keep working off it); only a plain left click is intercepted.
 *
 * The decision reads the per-tab depth from navDepth.ts, NOT history.length.
 * PR 2264 used history.length > 2 assuming a fresh tab is about:blank + page,
 * but a real tab opened onto a URL starts at 1 (Chrome and iOS Safari), so
 * explore -> profile read 2 and was treated as a fresh tab. Only Playwright
 * (which starts on about:blank) made the old check look right.
 */
export function BackLink({
  href,
  prefetch,
  className,
  "aria-label": ariaLabel,
  children,
}: {
  href: string;
  prefetch?: false;
  className?: string;
  "aria-label": string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <SiteLink
      href={href}
      prefetch={prefetch}
      className={className}
      aria-label={ariaLabel}
      // The phone top bar's back arrow presses this one (`TopBackButton`).
      data-back-link=""
      onClick={(e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (readNavDepth() > 1) router.back();
        else router.push(href);
      }}
    >
      {children}
    </SiteLink>
  );
}
