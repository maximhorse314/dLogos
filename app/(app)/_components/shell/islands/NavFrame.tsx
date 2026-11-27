"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type MutableRefObject,
  type ReactNode,
} from "react";
import type { LandingAction, LandingSurface } from "@/lib/landing/analytics";
import s from "../siteNav.module.css";
import { LazyToaster } from "./LazyToaster";

// Dialogs a visitor opens by choice. Mounted only while open, so their chunks
// fetch on the click that opens them, never with the nav (same as production).
const SignInDialog = dynamic(() => import("@/app/_shared/auth/SignInDialog").then((m) => m.SignInDialog), {
  ssr: false,
  loading: () => null,
});
const SearchOverlayHost = dynamic(() => import("./SearchOverlayHost").then((m) => m.SearchOverlayHost), {
  ssr: false,
  loading: () => null,
});

export type NavGroupKey = "who" | "resources";

interface NavState {
  pastFold: boolean;
  openMenu: NavGroupKey | null;
  setOpenMenu: (next: NavGroupKey | null | ((cur: NavGroupKey | null) => NavGroupKey | null)) => void;
  mobileOpen: boolean;
  setMobileOpen: (next: boolean | ((open: boolean) => boolean)) => void;
  burgerRef: MutableRefObject<HTMLButtonElement | null>;
  openSignIn: () => void;
  openSearch: () => void;
}

const NavContext = createContext<NavState | null>(null);

export function useNav(): NavState {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error("useNav must be used inside <NavFrame>");
  return ctx;
}

/** `landing.ctaClicked`, fired through the landing's own chokepoint — imported
 *  on the click so analytics stays out of the nav's first-load JS. */
export function trackNavCta(action: LandingAction, surface: LandingSurface, destination: string) {
  void import("@/lib/landing/analytics").then((m) =>
    m.trackLandingCta(action, surface, destination),
  );
}

/**
 * The one stateful piece of the signed-out bar: the `<header>` plus the state
 * every control shares (open dropdown, mobile sheet, sign-in, search, the two
 * scroll sentinels). Everything INSIDE the header arrives as server-rendered
 * children; only the small controls in `NavControls.tsx` read this context.
 *
 * Link clicks are handled once, by delegation on the header, instead of an
 * onClick per link: any link closes the open dropdown/sheet (as production's
 * per-link handlers do), and a link carrying `data-track-action` fires
 * `landing.ctaClicked` exactly as production's `LandingTrackedLink` does.
 */
export function NavFrame({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [pastFold, setPastFold] = useState(false);
  const [openMenu, setOpenMenu] = useState<NavGroupKey | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // The shadcn Toaster (sign-in / search toasts), mounted the first time either opens.
  const [toasts, setToasts] = useState(false);
  if ((signInOpen || searchOpen) && !toasts) setToasts(true);
  const burgerRef = useRef<HTMLButtonElement | null>(null);

  // Scrolled-state and past-the-fold via sentinels + IntersectionObserver
  // rather than a scroll listener (production's mechanism, unchanged).
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const foldRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const top = sentinelRef.current;
    const fold = foldRef.current;
    if (!top || !fold) return undefined;
    const topIo = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting));
    const foldIo = new IntersectionObserver(([entry]) => setPastFold(!entry.isIntersecting));
    topIo.observe(top);
    foldIo.observe(fold);
    return () => {
      topIo.disconnect();
      foldIo.disconnect();
    };
  }, []);

  // The sheet is a modal: hold body scroll and park the page out of the tab order.
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const behind = document.querySelectorAll("main, footer");
    behind.forEach((el) => el.setAttribute("inert", ""));
    return () => {
      document.body.style.overflow = prev;
      behind.forEach((el) => el.removeAttribute("inert"));
    };
  }, [mobileOpen]);

  // Escape closes whichever layer is open (the sheet hands focus back to the
  // burger); Cmd/Ctrl+K opens search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (e.key !== "Escape") return;
      setOpenMenu(null);
      setMobileOpen((open) => {
        if (open) burgerRef.current?.focus();
        return false;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const openSignIn = useCallback(() => setSignInOpen(true), []);
  const openSearch = useCallback(() => setSearchOpen(true), []);

  // The dialog has the viewer read again (the chrome swaps); the refresh lets the server route a
  // signed-in visitor (`proxy.ts` sends `/` to `/home`). A dismissal does neither.
  const closeSignIn = useCallback(() => setSignInOpen(false), []);
  const signedIn = useCallback(() => {
    setSignInOpen(false);
    router.refresh();
  }, [router]);

  const onHeaderClick = (e: MouseEvent<HTMLElement>) => {
    const link = (e.target as HTMLElement).closest("a");
    if (!link) return;
    const { trackAction, trackSurface } = link.dataset;
    if (trackAction && trackSurface) {
      trackNavCta(trackAction as LandingAction, trackSurface as LandingSurface, link.getAttribute("href") ?? "");
    }
    setOpenMenu(null);
    setMobileOpen(false);
  };

  const value = useMemo<NavState>(
    () => ({ pastFold, openMenu, setOpenMenu, mobileOpen, setMobileOpen, burgerRef, openSignIn, openSearch }),
    [pastFold, openMenu, mobileOpen, openSignIn, openSearch],
  );

  return (
    <NavContext.Provider value={value}>
      {/* 8px strip at the very top of the page flow; the observer flips the
          nav shadow when it scrolls away. */}
      <div ref={sentinelRef} aria-hidden="true" style={{ position: "absolute", top: 0, height: 8, width: 1 }} />
      <div ref={foldRef} aria-hidden="true" className={s.foldSentinel} />
      {/* onClick is delegated link handling only — every control inside is a real button/link. */}
      <header className={scrolled ? `${s.nav} ${s.navScrolled}` : s.nav} onClick={onHeaderClick}>
        {children}
      </header>
      {signInOpen && <SignInDialog onClose={closeSignIn} onSignedIn={signedIn} />}
      {searchOpen && <SearchOverlayHost onClose={() => setSearchOpen(false)} />}
      {toasts && <LazyToaster />}
    </NavContext.Provider>
  );
}
