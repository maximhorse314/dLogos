"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ThemeProvider } from "next-themes";
import {
  AUTH_PARAM,
  ONBOARDING_REQUEST_EVENT,
  asOnboardingMethod,
  pendingOnboarding,
  rememberOnboarding,
} from "@/app/_shared/onboarding/trigger";
import { initPosthog } from "@/app/_shared/analytics/initPosthog";
import { armReturnScroll } from "@/app/_shared/lib/returnScroll";
import { ViewerProvider } from "@/app/_shared/islands/viewer/ViewerProvider";
import { useSignedOutLightTheme } from "@/app/_shared/islands/viewer/signedOutTheme";
import { STEP_ROUTES } from "../../_lib/state";

/** The steps a fan reaches only after a write: a vote, a pledge or a boost. */
const AFTER_A_WRITE = new Set([STEP_ROUTES.backingComment, STEP_ROUTES.rally, STEP_ROUTES.done]);

/**
 * Shows the fan's own write on the page the flow exits to. The router reuses a page it showed in
 * the last 5 min (`staleTimes.dynamic`, docs/playbooks/caching.md §7), so the page the fan left to
 * vote would come back with its pre-vote counts and viewer state. After a write, leaving the flow
 * (a link, the hand-back, Back) refreshes the page it lands on: the cached copy shows at once and
 * the server's answer replaces it. The refresh waits a tick so an immediate remount cancels it.
 */
function RefreshOnExit() {
  const router = useRouter();
  const pathname = usePathname();
  const wrote = useRef(false);
  const exit = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    // Null only under the Pages-compat types (`pages/` holds /admin's API routes); never at runtime here.
    if (pathname && AFTER_A_WRITE.has(pathname)) wrote.current = true;
  }, [pathname]);

  useEffect(() => {
    // Mounted again straight away (dev's double mount, a new router): that was not an exit.
    clearTimeout(exit.current);
    return () => {
      exit.current = setTimeout(() => {
        if (wrote.current) router.refresh();
      }, 0);
    };
  }, [router]);

  return null;
}

/**
 * Keeps a sign-up's onboarding on the flow's URL (`?auth=`, part of the flow
 * state), so every exit carries it to the `(app)` page that opens it:
 *
 * - a sign-up made here (the comment step's sheet, the pledge step's code) is
 *   recorded for the tab (`onboarding/trigger`); this puts it on the URL. A
 *   `router.replace`, not `history.replaceState`: the server has to redraw the
 *   step so its links (Close, the hand-back, the dashboard) carry it too. It
 *   re-checks on every step change, so a step link drawn before the sign-up
 *   cannot drop it.
 * - an `?auth=` brought in (an X / Google callback returning to the flow) is
 *   recorded for the tab, so the browser's Back button out of the flow still
 *   lands on onboarding.
 */
function CarryOnboarding() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const sync = () => {
      const url = new URL(window.location.href);
      const inUrl = asOnboardingMethod(url.searchParams.get(AUTH_PARAM));
      if (inUrl) return rememberOnboarding(inUrl);
      const pending = pendingOnboarding();
      if (!pending) return;
      url.searchParams.set(AUTH_PARAM, pending);
      router.replace(url.pathname + url.search + url.hash, { scroll: false });
    };
    sync();
    window.addEventListener(ONBOARDING_REQUEST_EVENT, sync);
    return () => window.removeEventListener(ONBOARDING_REQUEST_EVENT, sync);
  }, [router, searchParams]);

  return null;
}

/**
 * The nominate route's providers — `app/providers.tsx` minus what this route
 * never renders. No TooltipProvider (no tooltips here; it cost ~17KB of Radix
 * on every visit), no PostHogProvider (nothing reads its context: capture goes
 * through `captureEvent`, the posthog-js singleton), no pledging host (Phase B).
 *
 * What stays: the theme — the stylesheet themes itself off the `.dark` class,
 * and a signed-out visitor is pinned to light from the layout hint, as the app
 * shell does — and PostHog's init, lazily, so the SDK stays out of the first
 * paint's JS, through the one App Router init (`_shared/analytics/initPosthog`).
 * `ViewerProvider` reads the viewer in the browser for the steps' `ViewerSwap`.
 *
 * The route is `(standalone)`, so it never opens onboarding: `CarryOnboarding`
 * keeps a sign-up's `?auth=` on the flow's URL for the `(app)` page it exits to.
 */
export function FlowProviders({ children }: { children: React.ReactNode }) {
  const forcedTheme = useSignedOutLightTheme();
  useEffect(() => void initPosthog(), []);
  // The page the fan left for the flow gets its scroll back when they return (`_shared/lib/returnScroll`).
  useEffect(() => armReturnScroll(), []);

  return (
    <ThemeProvider attribute="class" defaultTheme="light" forcedTheme={forcedTheme} disableTransitionOnChange>
      {/* A side effect with no output: nothing to hold. */}
      <Suspense fallback={null}>
        <CarryOnboarding />
      </Suspense>
      <RefreshOnExit />
      <ViewerProvider>{children}</ViewerProvider>
    </ThemeProvider>
  );
}
