import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronDown, Menu, Search, X } from "lucide-react";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { LandingTrackedLink, trackLandingCta } from "./analytics";
import { useStartNominationCta } from "./useStartNominationCta";
import { lockScroll } from "./scrollLock";
import { useAuthState } from "@/hooks/useAuthState";

// Both are dialogs a signed-out visitor opens by choice (search, sign in) —
// neither belongs in the bundle every landing visitor downloads just to read
// the hero. Split off so the nav renders instantly and these load on the
// click that actually needs them.
const SearchOverlay = dynamic(
  () => import("@/components/SearchOverlay").then((m) => m.SearchOverlay),
  { ssr: false, loading: () => null },
);
const SignInModal = dynamic(
  () => import("./SignInModal").then((m) => m.SignInModal),
  { ssr: false, loading: () => null },
);

interface NavDropItem {
  title: string;
  desc: string;
  href: string;
}

type NavGroupKey = "who" | "resources";

interface NavGroup {
  key: NavGroupKey;
  label: string;
  items: NavDropItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    key: "who",
    label: "Who it's for",
    items: [
      { title: "Fans", desc: "Make your dream episodes come to life", href: "/explore" },
      { title: "Podcasters", desc: "Grow your show before recording", href: "/podcasters" },
      { title: "Speakers", desc: "See where you're wanted", href: "/for-guests" },
      { title: "Sponsors", desc: "Back the episodes fans are asking for", href: "/sponsors" },
      { title: "Beneficiaries", desc: "Attach your cause to important conversations", href: "/for-beneficiaries" },
    ],
  },
  {
    key: "resources",
    label: "Resources",
    items: [
      { title: "How it works", desc: "Votes, topics, pledges, episode", href: "#how-it-works" },
      { title: "Blog", desc: "Essays on the future of discourse", href: "/blog" },
      { title: "FAQ", desc: "Short answers, no fine print", href: "/faq" },
    ],
  },
];

const PLAIN_LINKS = [
  { label: "Podcasts", href: "/podcasts" },
  { label: "Speakers", href: "/speakers" },
];

/** Every top-level destination, ungrouped, at the top of the mobile sheet.
 *  "Sign in" is appended separately — hidden once we know the visitor
 *  already has a session (see `showSignIn` below). */
const MOBILE_DLOGOS_LINKS = [...PLAIN_LINKS, { label: "Explore", href: "/explore" }];

/**
 * The dropdown panel (top: 64px, positioned against the fixed .nav) starts a
 * few px below the trigger's hover box, so a raw mouseleave close makes the
 * panel vanish while the pointer crosses that gap. A short grace timer closes
 * on wrapper mouseleave without dropping the pointer mid-travel.
 */
const CLOSE_GRACE_MS = 120;

export function Nav() {
  // Defaults to showing "Sign in" (today's behavior) until we know better —
  // a signed-out visitor never sees a flip, and a signed-in one loses the
  // link a beat after mount rather than never seeing it disappear.
  const { userSignedIn, isLoaded } = useAuthState();
  const showSignIn = !isLoaded || !userSignedIn;
  // Sign in is a BUTTON in both places now (it opens the landing's own modal),
  // so it is no longer part of the link list.
  const mobileDlogosLinks = MOBILE_DLOGOS_LINKS;
  const [signInOpen, setSignInOpen] = useState(false);
  // The same overlay the app bar opens, so search behaves identically whether
  // you are signed in or not.
  const [searchOpen, setSearchOpen] = useState(false);

  // A bare "#..." item only resolves on the landing, which is the only page
  // carrying those sections. This Nav now also renders for signed-out visitors
  // on /explore, /podcasts and /speakers, where the same link would scroll
  // nowhere — so off the landing it points back at the landing's section.
  const { pathname } = useRouter();
  const resolveHref = (href: string) =>
    href.startsWith("#") && pathname !== "/" ? `/${href}` : href;

  const { trigger: startNomination, modal: startNominationModal } = useStartNominationCta("nav");
  const { trigger: startNominationMobile, modal: startNominationMobileModal } = useStartNominationCta("mobile_nav");

  const [scrolled, setScrolled] = useState(false);
  const [openMenu, setOpenMenu] = useState<NavGroupKey | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeTimer = useRef<number | null>(null);

  // Scrolled-state via a sentinel + IntersectionObserver instead of a scroll
  // listener: the browser only calls back when the 8px top strip crosses the
  // viewport edge, not on every scroll frame.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Below the fold, the CTA lights up in the accent. Same mechanism: a
  // viewport-tall strip anchored at the document top — it can only ever be
  // in view or ABOVE it, so !isIntersecting means the reader has scrolled
  // past one full viewport.
  const [pastFold, setPastFold] = useState(false);
  const foldRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = foldRef.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([entry]) => setPastFold(!entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    // The sheet is a modal: park the page behind it out of the tab order, and
    // freeze the scroller (via lockScroll — nestable with SignInModal, see
    // that module). One trap lives here beyond the lock itself: the sheet
    // renders inside this <header>, and AppShell wraps signed-out content in
    // <main className="contents"> — so the header is INSIDE the main we used
    // to inert. An inert ancestor of its own modal makes Chromium skip the
    // whole subtree in hit-testing, and every control in the sheet (close
    // burger included) went dead. Skip any element that contains the header.
    const unlockScroll = lockScroll();
    // AppLayout's signed-out effect resets the html overflow on every resize
    // (on mobile it clears both), which drops this lock if the phone rotates or
    // the address bar collapses while the sheet is open — measured: the page
    // behind scrolled a full viewport. Re-apply on resize; our listener is
    // registered after AppLayout's, so it runs last and wins.
    const relock = () => {
      document.body.style.overflow = "hidden";
      document.documentElement.style.overflow = "hidden";
    };
    window.addEventListener("resize", relock);
    const header = burgerRef.current?.closest("header");
    const behind = Array.from(document.querySelectorAll("main, footer")).filter(
      (el) => !header || !el.contains(header)
    );
    behind.forEach((el) => el.setAttribute("inert", ""));
    return () => {
      window.removeEventListener("resize", relock);
      unlockScroll();
      behind.forEach((el) => el.removeAttribute("inert"));
    };
  }, [mobileOpen]);

  useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    },
    []
  );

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

  const closeMobile = () => setMobileOpen(false);

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const burgerRef = useRef<HTMLButtonElement | null>(null);

  // Escape closes whichever layer is open; the sheet returns focus to the
  // burger so keyboard users aren't dropped behind the closed dialog.
  // Cmd/Ctrl+K opens search — SearchOverlay doesn't self-register the
  // shortcut (the signed-in TopNavbar and legacy Navbar each own their copy),
  // so this bar has to carry it now that it replaces the legacy bar for
  // signed-out visitors app-wide.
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

  useEffect(() => {
    if (mobileOpen) {
      const first = sheetRef.current?.querySelector<HTMLElement>("a");
      first?.focus();
    }
  }, [mobileOpen]);

  const headerClassName = [s.nav];
  if (scrolled) headerClassName.push(s.navScrolled);

  return (
    <>
      {/* 8px strip at the very top of the page flow. The header is fixed, so
          this fragment sibling is what actually sits in the document and
          scrolls away; the observer flips the nav shadow when it does. */}
      <div
        ref={sentinelRef}
        aria-hidden="true"
        style={{ position: "absolute", top: 0, height: 8, width: 1 }}
      />
      <div ref={foldRef} aria-hidden="true" className={s.foldSentinel} />
      <header className={headerClassName.join(" ")}>
      <nav aria-label="Main" className={s.navInner}>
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

        <div className={s.navLeft}>
          {NAV_GROUPS.map((group) => {
            const isOpen = openMenu === group.key;
            return (
              <div key={group.key} onMouseEnter={cancelScheduledClose} onMouseLeave={scheduleClose}>
                <button
                  type="button"
                  className={isOpen ? `${s.navLink} ${s.navLinkOpen}` : s.navLink}
                  aria-expanded={isOpen}
                  onPointerEnter={(e) => {
                    // Touch synthesizes enter+click in one tap; hover-open is
                    // a mouse behavior, otherwise the tap opens then instantly
                    // toggles the menu closed.
                    if (e.pointerType !== "mouse") return;
                    cancelScheduledClose();
                    setOpenMenu(group.key);
                  }}
                  onClick={() => setOpenMenu((cur) => (cur === group.key ? null : group.key))}
                >
                  {group.label}
                  <ChevronDown
                    size={15}
                    className={isOpen ? `${s.navChevron} ${s.navChevronUp}` : s.navChevron}
                  />
                </button>
                {isOpen && (
                  <div className={s.dropdown}>
                    {group.items.map((item) => (
                      <Link
                        key={item.title}
                        href={resolveHref(item.href)}
                        className={s.dropdownItem}
                        onClick={() => setOpenMenu(null)}
                      >
                        <div className={s.dropdownItemTitle}>{item.title}</div>
                        <div className={s.dropdownItemDesc}>{item.desc}</div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {PLAIN_LINKS.map((link) => (
            <Link key={link.label} href={link.href} className={s.navLink}>
              {link.label}
            </Link>
          ))}
        </div>

        <Link href="/" className={s.wordmark}>
          dLogos
        </Link>

        <div className={s.navRight}>
          <LandingTrackedLink
            href="/explore"
            className={s.navLink}
            trackingAction="explore"
            trackingSurface="nav"
          >
            Explore
          </LandingTrackedLink>
          {/* Survives the mobile breakpoint via .navSignIn (the other nav
              links do not), so the bar carries a plain sign-in at every width
              rather than burying it in the sheet — this Nav is now the only
              chrome a signed-out visitor gets on content pages. */}
          {showSignIn && (
            <button
              type="button"
              className={`${s.navLink} ${s.navSignIn}`}
              onClick={() => {
                trackLandingCta("sign_in", "nav", "modal");
                setSignInOpen(true);
              }}
            >
              Sign in
            </button>
          )}
          {/* Sits immediately left of the CTA and survives the mobile
              breakpoint (the nav links do not), so the signed-out bar carries
              the same search affordance as the signed-in one. */}
          <button
            type="button"
            className={s.navSearch}
            aria-label="Search"
            onClick={() => setSearchOpen(true)}
          >
            <Search size={19} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${s.btnSecondary} ${s.navCta} ${pastFold ? s.navCtaLit : ""}`}
            onClick={startNomination}
          >
            Start a nomination
          </button>
        </div>
      </nav>

      {mobileOpen && (
        <div className={s.mobileSheet} role="dialog" aria-modal="true" aria-label="Menu" ref={sheetRef}>
          {/* Ungrouped top-level destinations first, no eyebrow: these and
              Sign in are what most visitors actually want, so they open the
              sheet rather than sitting under the "dLogos" label below the
              fold (measured: sheet 850px tall vs 780px viewport at 390px). */}
          <div>
            {mobileDlogosLinks.map((link) => (
              <Link key={link.label} href={link.href} className={s.dropdownItem} onClick={closeMobile}>
                <div className={s.dropdownItemTitle}>{link.label}</div>
              </Link>
            ))}
            {showSignIn && (
              <button
                type="button"
                className={s.dropdownItem}
                style={{ width: "100%", textAlign: "left" }}
                onClick={() => {
                  trackLandingCta("sign_in", "mobile_nav", "modal");
                  closeMobile();
                  setSignInOpen(true);
                }}
              >
                <div className={s.dropdownItemTitle}>Sign in</div>
              </button>
            )}
          </div>

          {NAV_GROUPS.map((group) => (
            <div key={group.key}>
              <span className={s.mobileGroupLabel}>{group.label}</span>
              {group.items.map((item) => (
                <Link key={item.title} href={resolveHref(item.href)} className={s.dropdownItem} onClick={closeMobile}>
                  <div className={s.dropdownItemTitle}>{item.title}</div>
                  <div className={s.dropdownItemDesc}>{item.desc}</div>
                </Link>
              ))}
            </div>
          ))}

          <div style={{ display: "grid", gap: 10, marginTop: 22 }}>
            <button
              type="button"
              className={s.btnPrimary}
              style={{ width: "100%" }}
              onClick={() => {
                closeMobile();
                startNominationMobile();
              }}
            >
              Start a nomination
            </button>
            <LandingTrackedLink
              href="/explore"
              className={s.btnSecondary}
              style={{ width: "100%" }}
              trackingAction="explore"
              trackingSurface="mobile_nav"
              onClick={closeMobile}
            >
              Explore hot nominations
            </LandingTrackedLink>
          </div>
        </div>
      )}
    </header>
      {/* Mounted only while open — same as the dynamic import itself, this is
          what makes SearchOverlay/SignInModal's chunks fetch on the click that
          opens them rather than the moment the nav renders. */}
      {signInOpen && <SignInModal open onClose={() => setSignInOpen(false)} />}
      {searchOpen && <SearchOverlay isOpen onClose={() => setSearchOpen(false)} />}
      {startNominationModal}
      {startNominationMobileModal}
    </>
  );
}
