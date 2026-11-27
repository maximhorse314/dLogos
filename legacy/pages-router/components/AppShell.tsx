import React, { useRef, useEffect, useState, createContext, useContext } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { LeftSidebar } from "./LeftSidebar";
import { TopNavbar } from "./TopNavbar";
import { ViewAsFanBanner } from "./admin/ViewAsFanBanner";
import { useChromeAuthSignal } from "@/hooks/useChromeAuthSignal";
import { clsx } from "clsx";
import { useSidebar } from "@/contexts/SidebarContext";
import { useBrand } from "@/contexts/BrandContext";

/**
 * AppShellViewport marks which of AppShell's two duplicated children subtrees
 * is currently rendering. AppShell renders the same children twice for
 * SSR — once under a `hidden md:block` desktop wrapper, once under a
 * `md:hidden` mobile wrapper. That means semantic elements (`<h1>`, IDs, etc.)
 * end up duplicated in the SSR HTML.
 *
 * Consumers can read this context to deduplicate: render the canonical
 * element only in `"desktop"` and a semantically-demoted fallback in
 * `"mobile"` (e.g. `<h1>` → `<h2>`). Outside of AppShell the value is
 * `"unknown"` and consumers should default to the canonical element.
 */
export type AppShellViewport = "desktop" | "mobile" | "unknown";
const AppShellViewportContext = createContext<AppShellViewport>("unknown");
export function useAppShellViewport(): AppShellViewport {
  return useContext(AppShellViewportContext);
}

interface AppShellProps {
  children: React.ReactNode;
  initialAuthSignal?: boolean;
}

export function AppShell({ children, initialAuthSignal = false }: AppShellProps) {
  const router = useRouter();
  const { pathname, asPath } = router;
  const { isCollapsed, toggleSidebar } = useSidebar();
  const mainRef = useRef<HTMLElement>(null);

  // Check if we're on testnet environment (build-time env var, consistent on SSR + client)
  const isTestnet = process.env.NEXT_PUBLIC_IS_TESTNET === "true";

  // Check if a campaign flow is active (prevents layout switch during modal flow)
  const [isCampaignFlowActive, setIsCampaignFlowActive] = useState(false);

  // Check for active campaign flow in sessionStorage
  // This prevents the AppShell layout from switching mid-flow when auth happens
  useEffect(() => {
    if (typeof window === "undefined") return;

    const checkCampaignFlow = () => {
      try {
        const flowState = sessionStorage.getItem("campaignFlowState");
        if (flowState) {
          const parsed = JSON.parse(flowState);
          setIsCampaignFlowActive(!!parsed.flowStep);
        } else {
          setIsCampaignFlowActive(false);
        }
      } catch {
        setIsCampaignFlowActive(false);
      }
    };

    // Check on mount
    checkCampaignFlow();

    // Listen for storage events (in case flow state changes)
    const handleStorageChange = () => checkCampaignFlow();
    window.addEventListener("storage", handleStorageChange);

    // Also check periodically in case of same-tab updates
    const interval = setInterval(checkCampaignFlow, 500);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
      clearInterval(interval);
    };
  }, []);

  // Scroll to top on route change for the main scroll container
  // Use asPath (actual URL) instead of pathname (template) to catch param changes
  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [asPath]);

  // Check if we're on landing pages where we don't want the app shell.
  // "/" never shows the shell — it's the delphi landing page for everyone.
  // Also don't show app shell if a campaign flow is active (prevents layout switch during modal flow)
  const brand = useBrand();

  // Feeds TopNavbar's own signed-in-vs-signed-out chrome (profile chip vs
  // sign-in button): the cookie-derived signal first, so SSR and the first
  // paint match, then the live auth state. Held while a nominate flow is open,
  // like AppLayout's and "/"'s: the three flip together or the chrome
  // disagrees with the page under a flow (see useChromeAuthSignal).
  const authForShell = useChromeAuthSignal(initialAuthSignal);

  // "/" is the delphi landing page for every visitor now (signed in or not),
  // so shell visibility there no longer depends on auth.
  // Mirrors AppLayout.isLandingPage, auth conjunct included: "/" is a landing
  // page only when signed OUT. Signed in it is the fan dashboard and takes the
  // app shell. If these two ever disagree the page shows two navbars or none.
  const isLandingPage = (pathname === "/" && !authForShell) || pathname === "/home";
  const isPodcastersPage = pathname === "/podcasters";

  // THE SHELL IS SIGNED-IN CHROME. A logged-out visitor is on the marketing
  // site, not in the app: they get the regular <Navbar> on every route and
  // never the sidebar (AppLayout mirrors this in `shellWillShow`).
  //
  // This previously rendered unconditionally on every route but "/", so that a
  // signed-in visitor whose `dlogos_signed_in` cookie was missing (legacy
  // session, fresh browser) never saw the shell mount late. That trade is now
  // made the other way round: `authForShell` still starts from the cookie so
  // SSR and first paint agree, and still re-syncs from live auth on hydrate —
  // so the stale-cookie case self-corrects with one late mount rather than
  // showing app chrome to anonymous visitors on every page.
  const shouldShowAppShell = authForShell && !isLandingPage && !isPodcastersPage && !isCampaignFlowActive && brand.id !== "podcastshaper";

  // Set app-shell-enabled attribute on root elements to lock page scroll to the shell
  useEffect(() => {
    if (typeof window !== "undefined" && shouldShowAppShell) {
      document.body.setAttribute("app-shell-enabled", "true");
      document.documentElement.setAttribute("app-shell-enabled", "true");
    } else {
      document.body.removeAttribute("app-shell-enabled");
      document.documentElement.removeAttribute("app-shell-enabled");
    }

    return () => {
      document.body.removeAttribute("app-shell-enabled");
      document.documentElement.removeAttribute("app-shell-enabled");
    };
  }, [shouldShowAppShell]);

  /*
   * ONE TREE, IN BOTH AUTH STATES — and that is the whole point of this shape.
   *
   * This used to be two returns: `<>{banner}{children}</>` signed out, and
   * `<>{banner}<chrome/><main>{children}</main></>` signed in. React reconciles by
   * position, so the moment `authForShell` flipped, `{children}` moved to a different slot
   * under a different parent and REACT UNMOUNTED AND REMOUNTED THE ENTIRE PAGE. Every
   * piece of page state went with it.
   *
   * The fan who paid for that was a first-time voter opening the pledge takeover from a
   * signed-out nomination page: the takeover collects identity and writes the vote before
   * it prepares the pledge, that identity write flips auth mid-interaction, and the
   * takeover was destroyed a moment later — leaving the fan back on the bare nomination
   * page with a cast vote and no pledge screen, having to tap Pledge a second time (which
   * then worked, because by then auth had already settled).
   *
   * `{cond && <X/>}` still OCCUPIES ITS SLOT when false, so the chrome can come and go
   * while `<main>` — and everything under it — keeps its position and its instance.
   *
   * With the shell off the wrapper has to leave no trace: `display: contents` so it
   * generates no box, and `role="presentation"` so pages that render their own `<main>`
   * (podcast, speaker, blog and episode pages all do) do not gain a second landmark.
   * Both are attribute-level changes, which is what lets them differ per auth state
   * without costing the identity this shape exists to preserve.
   */
  return (
    <>
      {/* Testnet Environment Banner */}
      {isTestnet && (
        <div className="bg-purple-600 dark:bg-purple-700 text-white text-center py-2 px-4 text-sm font-medium">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2">
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <strong>Testnet Environment:</strong>
            </span>
            <span>This is a testing environment with simulated data and early builds.</span>
            <Link
              href="https://dlogos.xyz"
              target="_blank"
              className="underline hover:no-underline font-medium whitespace-nowrap"
            >
              Visit live app at dlogos.xyz →
            </Link>
          </div>
        </div>
      )}

      {/*
        Desktop chrome — LeftSidebar and TopNavbar both use `position: fixed`
        (see LeftSidebar.tsx and TopNavbar.tsx) and are CSS-hidden below md,
        so we can render them as siblings of the single content area below
        without wrapping {children} a second time. Rendering children twice
        (the previous desktop/mobile split) duplicated h1s, ids, and JSON-LD
        in the SSR HTML and broke AEO/SEO crawler signals.

        THE SHELL IS SIGNED-IN CHROME. A logged-out visitor is on the marketing
        site, not in the app: they get the regular <Navbar> on every route and
        never the sidebar (AppLayout mirrors this in `shellWillShow`).
      */}
      {shouldShowAppShell && (
        <div className="hidden md:block">
          <LeftSidebar isCollapsed={isCollapsed} toggleSidebar={toggleSidebar} />
          <TopNavbar isCollapsed={isCollapsed} initialAuthSignal={authForShell} />
        </div>
      )}

      {/*
        Single content area, rendered once. With the shell on we offset for the
        fixed sidebar (ml-16 collapsed / ml-64 expanded) and fixed top navbar
        (pt-14), and this is the page's scroll container. On mobile the offsets
        collapse to zero — the chrome above is display:none below md, so the
        main fills the viewport. With the shell off it is inert and the document
        scrolls, exactly as it did when nothing was rendered here.
        AppShellViewportContext stays "desktop" because hydration always
        renders this single tree; consumers using useAppShellViewport() will
        still get a single canonical render of semantic elements like <h1>.
      */}
      <main
        ref={mainRef}
        className={
          shouldShowAppShell
            ? clsx(
                "h-screen overflow-y-auto custom-scrollbar bg-[#fbf6f0] dark:bg-[#0e0b16]",
                "md:pt-14 md:transition-[margin-left] md:duration-300",
                isCollapsed ? "md:ml-16" : "md:ml-64",
              )
            : "contents"
        }
        role={shouldShowAppShell ? undefined : "presentation"}
        data-app-shell-main={shouldShowAppShell ? "" : undefined}
      >
        <AppShellViewportContext.Provider value={shouldShowAppShell ? "desktop" : "unknown"}>
          {shouldShowAppShell && <ViewAsFanBanner />}
          {children}
        </AppShellViewportContext.Provider>
      </main>
    </>
  );
}

