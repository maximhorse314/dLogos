"use client";

import { useEffect } from "react";
import { initPosthog } from "@/app/_shared/analytics/initPosthog";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { getUserInfo } from "@/utils/userStorage";
import { formatClock } from "../../_lib/clock";

/**
 * The page's effects, none of which render anything:
 *
 * 1. PostHog. A `(standalone)` page has no shell providers, so it starts the
 *    lazy init itself, then sends `about.pageView`. "Signed in" is read in the
 *    browser: nothing on the server reads the viewer.
 * 2. Dark mode for what portals to <body> (the footer's toasts): <html>
 *    carries `.dark` while the page is mounted, unless something set it first.
 * 3. The spine. Each `[data-spine-section]` that crosses the middle of the
 *    screen lights its letter in the rail (`data-state` on
 *    `[data-spine-link]`: `active`, `passed`, or none), so the rail spells
 *    διάλογος as the reader goes down the page. The two sections without a
 *    letter (the case files, the market) keep the letter before them lit.
 * 4. The name story. `[data-beat-step]` markers scroll past a sticky stage;
 *    the one crossing the middle sets the stage's `data-beat`, which the CSS
 *    turns into the three beats of the word.
 * 5. Reveal on view. Every `[data-reveal]` block that starts below the fold
 *    is armed (hidden) and shown as it enters. Nothing is armed under reduced
 *    motion or in a hidden tab, which never reports an intersection: there
 *    everything simply stands.
 * 6. Cal openings: any `[data-book-call]` link (the signed-in header's
 *    "Book a call", the same link /for-hosts and /for-guests carry) fires
 *    `about.bookCall` with its value as the surface.
 * 7. The mission lights word by word. `[data-scroll-light]` gets `--lit`, 0
 *    while its centre sits low on the screen and 1 once it has risen past
 *    the middle; the CSS turns that into each word's brightness. Written on
 *    scroll (one frame at most per frame), never through React state. Reduced
 *    motion: never set, so the line stays fully lit (the CSS default).
 * 8. The case files' tabs (`[data-cases]`): click or arrow keys choose an
 *    exhibit (`aria-selected`, roving `tabIndex`, the other panels `hidden`).
 *    The deck turns to the next exhibit every CASE_TURN_MS while it is on
 *    screen and neither the pointer nor focus is inside it; `data-paused` on
 *    the deck pauses the tab's filling underline in step. The turn is a timer
 *    that counts only unpaused time (the real time between ticks, so a busy
 *    main thread firing them late does not slow it), never an animation
 *    callback (g50).
 *    Reduced motion: nothing turns on its own.
 * 9. The podcast era's clock (`[data-rec-time]`) counts up one second a
 *    second while the card is on screen. Reduced motion: it stays put.
 * 10. The live nominations turn (`[data-live-rotate]`). Each slot holds its
 *    cards in one cell, the queued ones `hidden`. Every LIVE_TURN_MS one slot,
 *    in turn, cross-fades to its next card (`data-turn` "in" on the arriving
 *    card, "out" on the leaving one, which is hidden once it has faded), so a
 *    new nomination fades in every few seconds and each slot changes three
 *    times as slowly. Like the case files, it counts only time the list is on
 *    screen with neither the pointer nor focus inside it. Reduced motion:
 *    the first three stand.
 */

/** How long each case file shows before the next; the tab's underline fills over the same time. */
const CASE_TURN_MS = 10_000;
const CASE_TICK_MS = 250;
/** How often one live slot turns to its next card, and how long the cross-fade takes (the CSS's 700ms). */
const LIVE_TURN_MS = 5_000;
const LIVE_FADE_MS = 700;

export function AboutEffects() {
  useEffect(() => {
    void initPosthog();
    const user = getUserInfo();
    captureEvent(ANALYTICS_EVENTS.about.pageView, {
      source: "about_page",
      user_signed_in: !!user,
      user_id: user?.id ?? null,
    });
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    if (html.classList.contains("dark")) return undefined;
    html.classList.add("dark");
    return () => html.classList.remove("dark");
  }, []);

  // 3. The spine.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return undefined;
    const sections = Array.from(document.querySelectorAll<HTMLElement>("[data-spine-section]"));
    const links = Array.from(document.querySelectorAll<HTMLElement>("[data-spine-link]"));
    if (sections.length === 0 || links.length === 0) return undefined;
    const order = sections.map((el) => el.id);
    const inBand = new Set<string>();
    const paint = (activeIndex: number) => {
      links.forEach((link) => {
        const index = order.indexOf(link.dataset.spineLink ?? "");
        const state = index === activeIndex ? "active" : index >= 0 && index < activeIndex ? "passed" : "";
        if (state) link.dataset.state = state;
        else delete link.dataset.state;
        if (state === "active") link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) inBand.add(entry.target.id);
          else inBand.delete(entry.target.id);
        }
        // The lowest section in the band wins: it is the one being read.
        let active = -1;
        inBand.forEach((id) => (active = Math.max(active, order.indexOf(id))));
        // A section with no letter (the case files, the market) holds the letter before it,
        // however the reader got there (a jump to #market included).
        if (active < 0) {
          const middle = window.innerHeight / 2;
          sections.forEach((el, i) => {
            if (el.getBoundingClientRect().top < middle) active = i;
          });
        }
        if (active >= 0) paint(active);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    sections.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // 4. The name story.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return undefined;
    const stage = document.querySelector<HTMLElement>("[data-name-stage]");
    const steps = Array.from(document.querySelectorAll<HTMLElement>("[data-beat-step]"));
    if (!stage || steps.length === 0) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) stage.dataset.beat = (entry.target as HTMLElement).dataset.beatStep ?? "0";
        }
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    steps.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // 5. Reveal on view.
  useEffect(() => {
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduceMotion || document.hidden || typeof IntersectionObserver === "undefined") return undefined;
    const blocks = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]")).filter(
      (el) => el.getBoundingClientRect().top > window.innerHeight * 0.92,
    );
    if (blocks.length === 0) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.reveal = "shown";
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.15 },
    );
    for (const el of blocks) {
      el.dataset.reveal = "armed";
      observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  // 6. Cal openings.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const call = (event.target as Element | null)?.closest?.<HTMLElement>("[data-book-call]");
      if (call?.dataset.bookCall) captureEvent(ANALYTICS_EVENTS.about.bookCall, { surface: call.dataset.bookCall });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // 7. The mission lights word by word.
  useEffect(() => {
    const line = document.querySelector<HTMLElement>("[data-scroll-light]");
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (!line || reduceMotion) return undefined;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const rect = line.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const centre = rect.top + rect.height / 2;
      // Dark with its centre at 88% of the screen, fully lit at 45%.
      const lit = (vh * 0.88 - centre) / (vh * 0.43);
      line.style.setProperty("--lit", String(Math.max(0, Math.min(1, lit))));
    };
    const request = () => {
      if (!frame) frame = window.requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
    };
  }, []);

  // 8. The case files.
  useEffect(() => {
    const deck = document.querySelector<HTMLElement>("[data-cases]");
    if (!deck) return undefined;
    const tabs = Array.from(deck.querySelectorAll<HTMLButtonElement>("[data-case-tab]"));
    const panels = Array.from(deck.querySelectorAll<HTMLElement>("[data-case-panel]"));
    if (tabs.length === 0 || tabs.length !== panels.length) return undefined;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    let active = 0;
    let elapsed = 0;
    let pointing = false;
    let focused = false;
    let onScreen = false;
    const paused = () => reduceMotion || pointing || focused || !onScreen;
    const paint = () => {
      deck.dataset.paused = paused() ? "true" : "false";
    };
    const select = (index: number, moveFocus = false) => {
      const next = (index + tabs.length) % tabs.length;
      if (next === active) return;
      active = next;
      elapsed = 0;
      tabs.forEach((tab, i) => {
        const on = i === active;
        tab.setAttribute("aria-selected", on ? "true" : "false");
        tab.tabIndex = on ? 0 : -1;
      });
      panels.forEach((panel, i) => {
        panel.hidden = i !== active;
      });
      if (moveFocus) tabs[active].focus();
    };

    const onClick = (event: MouseEvent) => {
      const tab = (event.target as Element | null)?.closest<HTMLElement>("[data-case-tab]");
      if (tab) select(Number(tab.dataset.caseTab));
    };
    const onKey = (event: KeyboardEvent) => {
      if (!(event.target as Element | null)?.closest("[data-case-tab]")) return;
      const keys: Record<string, number> = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: tabs.length - 1 };
      if (!(event.key in keys)) return;
      event.preventDefault();
      select(keys[event.key], true);
    };
    const onEnter = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      pointing = true;
      paint();
    };
    const onLeave = () => {
      pointing = false;
      paint();
    };
    const onFocusIn = () => {
      focused = true;
      paint();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (deck.contains(event.relatedTarget as Node | null)) return;
      focused = false;
      paint();
    };
    deck.addEventListener("click", onClick);
    deck.addEventListener("keydown", onKey);
    deck.addEventListener("pointerenter", onEnter);
    deck.addEventListener("pointerleave", onLeave);
    deck.addEventListener("focusin", onFocusIn);
    deck.addEventListener("focusout", onFocusOut);

    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            onScreen = entry?.isIntersecting ?? false;
            paint();
          }, { threshold: 0.2 });
    io?.observe(deck);
    paint();

    // Counts the real time between ticks, not the tick length: a busy main thread fires ticks late.
    let last = performance.now();
    const timer = reduceMotion
      ? 0
      : window.setInterval(() => {
          const now = performance.now();
          const step = now - last;
          last = now;
          if (paused() || document.hidden) return;
          elapsed += step;
          if (elapsed >= CASE_TURN_MS) select(active + 1);
        }, CASE_TICK_MS);

    return () => {
      window.clearInterval(timer);
      io?.disconnect();
      deck.removeEventListener("click", onClick);
      deck.removeEventListener("keydown", onKey);
      deck.removeEventListener("pointerenter", onEnter);
      deck.removeEventListener("pointerleave", onLeave);
      deck.removeEventListener("focusin", onFocusIn);
      deck.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // 9. The podcast era's clock.
  useEffect(() => {
    const clock = document.querySelector<HTMLElement>("[data-rec-time]");
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (!clock || reduceMotion || typeof IntersectionObserver === "undefined") return undefined;
    let seconds = Number(clock.dataset.recTime) || 0;
    let onScreen = false;
    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? false;
    });
    io.observe(clock);
    const timer = window.setInterval(() => {
      if (!onScreen || document.hidden) return;
      seconds += 1;
      clock.textContent = formatClock(seconds);
    }, 1000);
    return () => {
      window.clearInterval(timer);
      io.disconnect();
    };
  }, []);

  // 10. The live nominations turn.
  useEffect(() => {
    const list = document.querySelector<HTMLElement>("[data-live-rotate]");
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (!list || reduceMotion) return undefined;
    const slots = Array.from(list.children)
      .map((slot) => Array.from(slot.querySelectorAll<HTMLElement>("[data-live-card]")))
      .filter((cards) => cards.length > 1);
    if (slots.length === 0) return undefined;

    let turn = 0;
    let elapsed = 0;
    let pointing = false;
    let focused = false;
    let onScreen = false;
    // Pending fade-outs, finished at once on cleanup so no slot is left holding two cards.
    const fades = new Map<number, () => void>();
    const turnSlot = () => {
      const cards = slots[turn % slots.length];
      turn += 1;
      const current = Math.max(0, cards.findIndex((card) => !card.hidden));
      const leaving = cards[current];
      const arriving = cards[(current + 1) % cards.length];
      arriving.dataset.turn = "in";
      arriving.hidden = false;
      // A forced layout commits the arriving card's start state, so clearing it transitions.
      void arriving.offsetWidth;
      delete arriving.dataset.turn;
      leaving.dataset.turn = "out";
      const finish = () => {
        leaving.hidden = true;
        delete leaving.dataset.turn;
      };
      const id = window.setTimeout(() => {
        fades.delete(id);
        finish();
      }, LIVE_FADE_MS);
      fades.set(id, finish);
    };

    const onEnter = (event: PointerEvent) => {
      if (event.pointerType === "mouse") pointing = true;
    };
    const onLeave = () => {
      pointing = false;
    };
    const onFocusIn = () => {
      focused = true;
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!list.contains(event.relatedTarget as Node | null)) focused = false;
    };
    list.addEventListener("pointerenter", onEnter);
    list.addEventListener("pointerleave", onLeave);
    list.addEventListener("focusin", onFocusIn);
    list.addEventListener("focusout", onFocusOut);
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            onScreen = entry?.isIntersecting ?? false;
          }, { threshold: 0.3 });
    io?.observe(list);

    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const step = now - last;
      last = now;
      if (!onScreen || pointing || focused || document.hidden) return;
      elapsed += step;
      if (elapsed < LIVE_TURN_MS) return;
      elapsed = 0;
      turnSlot();
    }, CASE_TICK_MS);

    return () => {
      window.clearInterval(timer);
      fades.forEach((finish, id) => {
        window.clearTimeout(id);
        finish();
      });
      io?.disconnect();
      list.removeEventListener("pointerenter", onEnter);
      list.removeEventListener("pointerleave", onLeave);
      list.removeEventListener("focusin", onFocusIn);
      list.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  return null;
}
