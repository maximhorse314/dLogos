"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { ChevronDown, Menu, X } from "lucide-react";
import s from "../siteNav.module.css";
import { FlowLinkHere } from "@/app/_shared/islands/FlowLinkHere";
import { trackNavCta, useNav, type NavGroupKey } from "./NavFrame";

/**
 * The signed-out bar's moving parts, each as small as it can be. Labels, link
 * lists and panel markup arrive from the server as children; these only own
 * the open/closed state (via NavFrame's context) and the click handlers.
 */

/** The dropdown panel starts a few px below the trigger's hover box, so a raw
 *  mouseleave close would drop the panel while the pointer crosses that gap. */
const CLOSE_GRACE_MS = 120;

export function NavMenuGroup({
  groupKey,
  label,
  children,
}: {
  groupKey: NavGroupKey;
  label: string;
  /** The panel's items (server-rendered links). */
  children: ReactNode;
}) {
  const { openMenu, setOpenMenu } = useNav();
  const isOpen = openMenu === groupKey;
  const closeTimer = useRef<number | null>(null);

  const cancelScheduledClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  const scheduleClose = () => {
    cancelScheduledClose();
    closeTimer.current = window.setTimeout(() => setOpenMenu(null), CLOSE_GRACE_MS);
  };
  useEffect(() => cancelScheduledClose, []);

  return (
    <div onMouseEnter={cancelScheduledClose} onMouseLeave={scheduleClose}>
      <button
        type="button"
        className={isOpen ? `${s.navLink} ${s.navLinkOpen}` : s.navLink}
        aria-expanded={isOpen}
        onPointerEnter={(e) => {
          // Touch synthesizes enter+click in one tap; hover-open is mouse-only,
          // otherwise the tap opens then instantly toggles the menu closed.
          if (e.pointerType !== "mouse") return;
          cancelScheduledClose();
          setOpenMenu(groupKey);
        }}
        onClick={() => setOpenMenu((cur) => (cur === groupKey ? null : groupKey))}
      >
        {label}
        <ChevronDown size={15} className={isOpen ? `${s.navChevron} ${s.navChevronUp}` : s.navChevron} />
      </button>
      {isOpen && <div className={s.dropdown}>{children}</div>}
    </div>
  );
}

export function NavBurger() {
  const { mobileOpen, setMobileOpen, burgerRef } = useNav();
  return (
    <button
      type="button"
      ref={burgerRef}
      className={s.navBurger}
      aria-label="Menu"
      aria-expanded={mobileOpen}
      onClick={() => setMobileOpen((open) => !open)}
    >
      {mobileOpen ? <X size={20} /> : <Menu size={20} />}
    </button>
  );
}

/** The mobile sheet. Its contents are server-rendered and only mounted while open. */
export function NavMobileSheet({ children }: { children: ReactNode }) {
  const { mobileOpen } = useNav();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (mobileOpen) sheetRef.current?.querySelector<HTMLElement>("a")?.focus();
  }, [mobileOpen]);
  if (!mobileOpen) return null;
  return (
    <div className={s.mobileSheet} role="dialog" aria-modal="true" aria-label="Menu" ref={sheetRef}>
      {children}
    </div>
  );
}

export function NavSearchButton({ children }: { children: ReactNode }) {
  const { openSearch } = useNav();
  return (
    <button type="button" className={s.navSearch} aria-label="Search" onClick={openSearch}>
      {children}
    </button>
  );
}

export function NavSignInButton({
  surface,
  className,
  style,
  children,
}: {
  surface: "nav" | "mobile_nav";
  className: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const { openSignIn, setMobileOpen } = useNav();
  return (
    <button
      type="button"
      className={className}
      style={style}
      onClick={() => {
        trackNavCta("sign_in", surface, "modal");
        setMobileOpen(false);
        openSignIn();
      }}
    >
      {children}
    </button>
  );
}

/** The bar's one button: Sign in, lit to the accent once the hero scrolls away. */
export function NavBarSignIn() {
  const { pastFold } = useNav();
  return (
    <NavSignInButton surface="nav" className={`${s.btnSecondary} ${s.navCta} ${pastFold ? s.navCtaLit : ""}`}>
      Sign in
    </NavSignInButton>
  );
}

/**
 * The mobile sheet's "Start a nomination" → the App Router nominate flow, a link
 * with this page as its return path (`FlowLinkHere`), so a tap shows the shell's
 * pending bar.
 */
export function NavStartNomination() {
  const { setMobileOpen } = useNav();

  const start = () => {
    setMobileOpen(false);
    // Same event and destination as production (`useStartNominationCta`), so
    // the landing.ctaClicked breakdowns stay comparable across routers.
    trackNavCta("start_nomination", "mobile_nav", "engage_modal");
  };

  return (
    <FlowLinkHere className={s.btnPrimary} style={{ width: "100%" }} onClick={start}>
      Start a nomination
    </FlowLinkHere>
  );
}
