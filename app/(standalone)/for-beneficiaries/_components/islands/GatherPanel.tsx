"use client";

import { useEffect, useRef, useState } from "react";
import { GatherView } from "../GatherView";

/**
 * `GatherView`, looping: the asks scatter, then gather beside one conversation, while the panel is
 * on screen. Under reduced motion the CSS rests the asks in their gathered places and this never
 * starts. Loaded late by `LazyGatherPanel` (`lazy.tsx`); until then the server's scattered asks
 * are on screen.
 */

const GATHER_AFTER_MS = 1600;
const HOLD_GATHERED_MS = 4400;
const HOLD_SCATTERED_MS = 2600;

export function GatherPanel() {
  const ref = useRef<HTMLDivElement>(null);
  const [gathered, setGathered] = useState(false);

  useEffect(() => {
    const panel = ref.current;
    if (!panel) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;

    let timer = 0;
    let visible = false;
    let state = false;
    const step = (next: boolean, wait: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        state = next;
        setGathered(next);
        step(!next, next ? HOLD_GATHERED_MS : HOLD_SCATTERED_MS);
      }, wait);
    };
    const sync = () => {
      if (visible && !document.hidden) step(!state, state ? HOLD_GATHERED_MS : GATHER_AFTER_MS);
      else window.clearTimeout(timer);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        sync();
      },
      { threshold: 0.35 },
    );
    observer.observe(panel);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return <GatherView gathered={gathered} panelRef={ref} />;
}
