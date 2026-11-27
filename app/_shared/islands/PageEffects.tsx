"use client";

import { scrollToTopOf } from "../primitives/delegated";
import { useEffect } from "react";

/**
 * The page's scroll-driven visuals, all in ONE effect that renders nothing:
 *
 * 1. **Section nav** — which pill is active (`data-active` on
 *    `[data-nav-section]`), the progress bar width, keeping the active pill
 *    centred in the scroller, and smooth-scrolling a pill click to its section.
 *    Same rule as the Pages route: the active section is the last one whose top
 *    has passed a 120px line; the first pill is active at the top.
 * 2. **Sticky section headers** — `data-stuck` on each `[data-sticky-row]`
 *    (same pin/deadband rule as `V3SectionHeader`) plus the spacer that holds
 *    the height a stuck header gives up. Every visual is a CSS variant on that
 *    attribute.
 * 3. **Mobile sticky Vote bar** — `data-visible` once the mobile sign card has
 *    scrolled off the top.
 * 4. **Deep links** — `?f=<section>`, a canonical `#id` and each page's legacy
 *    ids (`aliases`: the Pages route's old DOM ids / navIds, from the page's
 *    section registry) scroll to the section, and hold it there while the
 *    sections above it stream in.
 * 5. **Row links** — a click anywhere on a `[data-row]` that isn't on one of
 *    its own controls follows the row's `a[data-row-link]` (a table row can't
 *    be one link; the original sets `onClick` on the `<tr>`). Clicking the
 *    anchor keeps it a soft navigation when it is one.
 * 6. **URL flags** — an element marked `data-url-flag="<param>"` is shown when the
 *    URL has `?<param>=1` (or `true`) and hidden otherwise; with
 *    `data-url-flag-off` the reverse. A cached page renders both variants and
 *    the query string picks one (the nomination page's `?promo=1`).
 *
 * The nav, its pills and the mobile vote card may stream in after this mounts
 * (each is its own Suspense region), so they are looked up again until found.
 * Sections, nav pills and headers are all server-rendered; this only toggles
 * attributes on them, so no section is a Client Component. A region can hydrate after this has
 * toggled it, so the pills and `[data-url-flag]` elements carry `suppressHydrationWarning`. Shared by every
 * App Router page; the nav contract is `[data-section-nav]` containing
 * `[data-nav-section]` pills and a `[data-nav-progress]` bar. The bar tracks the
 * active pill, or — with `data-nav-progress="scroll"` — the page's scroll
 * position (the podcast page's original).
 */

const ACTIVE_LINE = 120;
const UNSTICK_DEADBAND = 16;

export function PageEffects({ aliases = {} }: { aliases?: Record<string, string> }) {
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>("[data-section-nav]");
    let scroller: HTMLElement | null = null;
    let pills: HTMLElement[] = [];
    let navIds: string[] = [];
    const bar = nav?.querySelector<HTMLElement>("[data-nav-progress]") ?? null;
    // The pills are a streamed region: picked up once they are in the document.
    const findPills = () => {
      if (pills.length > 0 || !nav) return;
      scroller = nav.querySelector<HTMLElement>("[data-nav-scroller]");
      pills = Array.from(nav.querySelectorAll<HTMLElement>("[data-nav-section]"));
      navIds = pills.map((p) => p.dataset.navSection!);
      if (pills.length > 0) active = "";
    };

    const query = new URLSearchParams(window.location.search);
    const applyUrlFlags = () => {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-url-flag]"))) {
        const on = ["1", "true"].includes(query.get(el.dataset.urlFlag!) ?? "");
        el.hidden = el.hasAttribute("data-url-flag-off") ? on : !on;
      }
    };

    let active = "";
    let ignoreUntil = 0;

    const setActive = (id: string) => {
      if (!id || id === active) return;
      active = id;
      let activePill: HTMLElement | null = null;
      for (const pill of pills) {
        const on = pill.dataset.navSection === id;
        pill.dataset.active = String(on);
        if (on) activePill = pill;
      }
      if (!activePill || !scroller) return;
      scroller.scrollTo({
        left: activePill.offsetLeft - scroller.offsetWidth / 2 + activePill.offsetWidth / 2,
        behavior: "smooth",
      });
      if (bar && bar.dataset.navProgress !== "scroll" && pills.length >= 2) {
        const first = pills[0];
        const last = pills[pills.length - 1];
        const from = first.offsetLeft + first.offsetWidth / 2;
        const to = last.offsetLeft + last.offsetWidth / 2;
        const at = activePill.offsetLeft + activePill.offsetWidth / 2;
        bar.style.width = `${to > from ? Math.max(((at - from) / (to - from)) * 100, 0) : 0}%`;
      }
    };

    // A section that streamed in empty (it had nothing to show) keeps its
    // wrapper but no element children: hide its pill, as the Pages routes leave
    // it out of the nav. A pending section still holds its skeleton, so it stays.
    const syncPills = () => {
      for (const pill of pills) {
        const el = document.querySelector<HTMLElement>(`[data-section-ref-key="${pill.dataset.navSection}"]`);
        pill.hidden = !!el && el.childElementCount === 0;
      }
    };

    const updateActive = () => {
      findPills();
      applyUrlFlags();
      syncPills();
      if (!navIds.length || Date.now() < ignoreUntil) return;
      let bestId = navIds[0];
      let bestTop = -Infinity;
      // The signed-in shell's fixed top bar (`--shell-top`, 0 when signed out).
      const shellTop = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--shell-top")) || 0;
      for (const id of navIds) {
        const el = document.querySelector<HTMLElement>(`[data-section-ref-key="${id}"]`);
        if (!el || !el.offsetParent || el.childElementCount === 0) continue;
        const top = el.getBoundingClientRect().top;
        // A section jumped to lands at its scroll-margin (160px for five of
        // them), below the 120px line; it still counts as reached.
        const line = shellTop + Math.max(ACTIVE_LINE, (parseFloat(getComputedStyle(el).scrollMarginTop) || 0) + 32);
        if (top <= line && top > bestTop) {
          bestTop = top;
          bestId = id;
        }
      }
      setActive(bestId);
    };

    // ── Sticky headers ──
    // Queried every frame, not once: sections stream in (Suspense) after this
    // effect has run. Per-header state lives on a WeakMap keyed by the row.
    type StickyState = { pinLine: number | null; openHeight: number | null; stuck: boolean };
    const stickyState = new WeakMap<HTMLElement, StickyState>();
    const rowHeight = (row: HTMLElement) => row.offsetHeight + (parseFloat(getComputedStyle(row).marginBottom) || 0);

    const updateSticky = () => {
      for (const section of Array.from(document.querySelectorAll<HTMLElement>("[data-sticky-section]"))) {
        const sentinel = section.querySelector<HTMLElement>(":scope > [data-sticky-sentinel]");
        const row = section.querySelector<HTMLElement>(":scope > [data-sticky-row]");
        const spacer = section.querySelector<HTMLElement>(":scope > [data-sticky-spacer]");
        if (!sentinel || !row) continue;
        let h = stickyState.get(row);
        if (!h) stickyState.set(row, (h = { pinLine: null, openHeight: null, stuck: false }));
        const sentinelTop = sentinel.getBoundingClientRect().top;
        const rowTop = row.getBoundingClientRect().top;
        const pinned = rowTop - sentinelTop > 0.5;
        if (pinned) h.pinLine = rowTop;
        const next = h.stuck && h.pinLine !== null ? sentinelTop < h.pinLine + UNSTICK_DEADBAND : pinned;
        if (next === h.stuck) continue;
        h.openHeight = next ? rowHeight(row) : null;
        h.stuck = next;
        row.dataset.stuck = String(next);
        if (spacer) {
          spacer.style.height = next && h.openHeight !== null ? `${Math.max(0, h.openHeight - rowHeight(row))}px` : "";
        }
      }
    };

    // ── Mobile sticky vote bar ──
    let observer: IntersectionObserver | null = null;
    const watchMobileCard = () => {
      if (observer) return;
      const mobileCard = document.querySelector<HTMLElement>("[data-mobile-vote-card]");
      const mobileBar = document.querySelector<HTMLElement>("[data-mobile-vote-bar]");
      if (!mobileCard || !mobileBar) return;
      observer = new IntersectionObserver(([entry]) => {
        mobileBar.dataset.visible = String(!entry.isIntersecting && entry.boundingClientRect.bottom < 0);
      });
      observer.observe(mobileCard);
    };
    watchMobileCard();

    const updateScrollProgress = () => {
      if (!bar || bar.dataset.navProgress !== "scroll") return;
      const max = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      bar.style.width = `${max > 0 ? Math.max(0, Math.min(100, (window.scrollY / max) * 100)) : 0}%`;
    };

    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        watchMobileCard();
        updateActive();
        updateSticky();
        updateScrollProgress();
      });
    };

    const scrollToSection = (id: string, slow = false) => {
      const el = document.querySelector<HTMLElement>(`[data-section-ref-key="${id}"]`) ?? document.getElementById(id);
      if (!el) return;
      if (navIds.includes(id)) {
        setActive(id);
        ignoreUntil = Date.now() + (slow ? 1600 : 1200);
      }
      // `content-visibility: auto` sections above the target take their real
      // height as they paint, which moves the target mid-scroll. Lay them all
      // out once first — the Pages route's force-mount-before-scroll, in CSS.
      for (const deferred of Array.from(document.querySelectorAll<HTMLElement>("[style*='content-visibility']"))) {
        deferred.style.contentVisibility = "visible";
      }
      requestAnimationFrame(() => {
        if (slow) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          return;
        }
        // A nav jump lands the section's top edge right under the pinned bars, not
        // at its scroll-margin: the previous section — and its pinned heading —
        // must be fully scrolled away, or the reader sees the wrong heading.
        scrollToTopOf(el);
      });
    };

    const onClick = (event: MouseEvent) => {
      const clicked = event.target as Element | null;
      const row = clicked?.closest?.<HTMLElement>("[data-row]");
      if (row && !clicked?.closest("a, button, input, label, select, [data-action], [data-dialog]")) {
        row.querySelector<HTMLAnchorElement>("a[data-row-link]")?.click();
        return;
      }
      const link = clicked?.closest?.<HTMLAnchorElement>("a[href^='#']");
      if (!link) return;
      const id = link.getAttribute("href")!.slice(1);
      const target = aliases[id] ?? id;
      if (!document.querySelector(`[data-section-ref-key="${target}"]`)) return;
      event.preventDefault();
      scrollToSection(target);
      history.replaceState(null, "", `#${target}`);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    document.addEventListener("click", onClick);
    updateActive();
    updateSticky();
    updateScrollProgress();
    if (!active && navIds[0]) setActive(navIds[0]);

    // Deep links: ?f=<id> (Pages route contract) and legacy hashes.
    const params = new URLSearchParams(window.location.search);
    const f = params.get("f");
    const hash = window.location.hash.replace(/^#/, "");
    const deepLink = f
      ? (aliases[f] ?? f)
      : (aliases[hash] ?? (hash && document.querySelector(`[data-section-ref-key="${hash}"]`) ? hash : null));
    const timer = deepLink ? window.setTimeout(() => scrollToSection(deepLink, true), 300) : 0;

    // The sections above the target stream in after that scroll and push it
    // down. Hold it in place while the page is still growing — until the fan
    // scrolls themselves, or for 6 s at most (the Pages route renders the
    // whole page before its scroll, so it never needed this).
    let hold: ResizeObserver | null = null;
    const release = () => {
      hold?.disconnect();
      hold = null;
      for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) window.removeEventListener(type, release);
    };
    if (deepLink) {
      const target = () =>
        document.querySelector<HTMLElement>(`[data-section-ref-key="${deepLink}"]`) ?? document.getElementById(deepLink);
      hold = new ResizeObserver(() => target()?.scrollIntoView({ block: "center" }));
      hold.observe(document.body);
      for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(type, release, { passive: true });
      window.setTimeout(release, 6000);
    }

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      document.removeEventListener("click", onClick);
      observer?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      release();
    };
    // `aliases` is a server-rendered constant per page; it never changes on a mounted page.
  }, []);

  return null;
}
