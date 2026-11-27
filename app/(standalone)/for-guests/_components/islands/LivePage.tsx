"use client";

import { useEffect, useRef, useState } from "react";
import type { LiveSpeaker } from "../../_lib/types";
import { LiveView, firstShow } from "../LiveView";

/**
 * `LiveView`, live: until the reader picks a show, the card walks through them on its own (only
 * while it is on screen, paused under the pointer or focus, never with reduced motion); the first
 * pick stops that for good. Loaded late by `LazyLivePage` (`lazy.tsx`); until then the server's
 * first show is on screen.
 */

const ADVANCE_MS = 5200;

export function LivePage({ live }: { live: LiveSpeaker }) {
  const ref = useRef<HTMLDivElement>(null);
  // `seen` is every show picked so far: their voters' faces load when first shown, and stay.
  const [view, setView] = useState(() => {
    const first = firstShow(live);
    return { selected: first, seen: [first] };
  });
  const selected = view.selected;
  const pick = (next: number | ((current: number) => number)) =>
    setView((v) => {
      const n = typeof next === "function" ? next(v.selected) : next;
      return { selected: n, seen: v.seen.includes(n) ? v.seen : [...v.seen, n] };
    });
  const [picked, setPicked] = useState(false);
  const count = live.shows.length;

  useEffect(() => {
    const card = ref.current;
    if (!card || picked || count < 2) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;

    let timer = 0;
    let visible = false;
    let held = false;
    const schedule = () => {
      window.clearTimeout(timer);
      if (!visible || held || document.hidden) return;
      timer = window.setTimeout(() => {
        pick((i) => (i + 1) % count);
        schedule();
      }, ADVANCE_MS);
    };
    const hold = () => {
      held = true;
      window.clearTimeout(timer);
    };
    const release = () => {
      held = false;
      schedule();
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        schedule();
      },
      { threshold: 0.4 },
    );
    observer.observe(card);
    card.addEventListener("pointerenter", hold);
    card.addEventListener("pointerleave", release);
    card.addEventListener("focusin", hold);
    card.addEventListener("focusout", release);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      card.removeEventListener("pointerenter", hold);
      card.removeEventListener("pointerleave", release);
      card.removeEventListener("focusin", hold);
      card.removeEventListener("focusout", release);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [picked, count]);

  return (
    <LiveView
      live={live}
      selected={selected}
      seen={view.seen}
      cardRef={ref}
      onPick={(i) => {
        setPicked(true);
        pick(i);
      }}
    />
  );
}
