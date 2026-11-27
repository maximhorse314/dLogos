"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import { nextStepPrefetchable } from "../lib/routes";

/** The longest the prefetch waits for an idle period: an animating step (a vote's beat, a celebration) leaves a phone none. */
const IDLE_DEADLINE_MS = 1000;
/** Safari has no `requestIdleCallback`: a short beat after the commit instead. */
const NO_IDLE_DELAY_MS = 200;

/** The hrefs prefetched in this document: each once, however often a step renders or remounts. */
const prefetched = new Set<string>();

/**
 * THE ONE EXCEPTION TO RULE 9 (docs/playbooks/page.md §11): a flow step prefetches the page the fan
 * very probably goes to next, the whole page (`PrefetchKind.FULL`: the step's holes rendered with
 * their data, as a tap would ask), so the tap commits it from the router's cache with no request.
 *
 * `href` is the exact URL the step's next control navigates to, or `null` until the step knows it
 * (its data is published; a vote's or a confirmed payment's id is in). Only a route classified
 * `"next-step"` is prefetched (`nextStepPrefetchable`): an exit out of the flow stays off. Once per
 * href per document, on idle. Only navigations: never a Server Action, never a money call.
 * The callers are listed in `staticPageRegistry.test.ts` (`NEXT_STEP_CONTROLS`).
 */
export function useNextStepPrefetch(href: string | null) {
  const router = useRouter();
  useEffect(() => {
    if (!href || prefetched.has(href) || !nextStepPrefetchable(href)) return;
    const run = () => {
      prefetched.add(href);
      router.prefetch(href, { kind: PrefetchKind.FULL });
    };
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(run, { timeout: IDLE_DEADLINE_MS });
      return () => window.cancelIdleCallback(handle);
    }
    const handle = window.setTimeout(run, NO_IDLE_DELAY_MS);
    return () => window.clearTimeout(handle);
  }, [href, router]);
}
