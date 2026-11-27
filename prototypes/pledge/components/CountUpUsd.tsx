"use client";

import React, { useEffect, useRef, useState } from "react";
import { formatUsd } from "./potLogic";

interface CountUpUsdProps {
  cents: number;
  /** Animation length in ms. Default 1100. */
  durationMs?: number;
  className?: string;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Money count-up. Two behaviours in one component:
 *  - intro: climbs 0 → value the first time it scrolls into view;
 *  - change: climbs previous → next on every later change (the Champion
 *    screen's pot tick-up), so a fresh pledge is *seen* landing in the pot.
 * Respects prefers-reduced-motion by snapping.
 */
export function CountUpUsd({ cents, durationMs = 1100, className }: CountUpUsdProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [display, setDisplay] = useState(cents);
  const displayRef = useRef(cents);
  const hasIntroedRef = useRef(false);
  const initialRef = useRef(cents);

  useEffect(() => {
    displayRef.current = display;
  }, [display]);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      setDisplay(cents);
      return;
    }

    let rafId: number | null = null;
    let cancelled = false;

    const animate = (fromCents: number) => {
      const start = performance.now();
      const tick = (now: number) => {
        if (cancelled) return;
        const t = Math.min(1, (now - start) / durationMs);
        const raw = fromCents + (cents - fromCents) * easeOutCubic(t);
        // Snap intermediate frames to whole dollars — interpolating raw cents
        // flashes "$28,425.67" mid-climb on a whole-dollar pot.
        setDisplay(t < 1 ? Math.round(raw / 100) * 100 : cents);
        if (t < 1) rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    };

    // Post-mount change (a pledge just landed): climb from where we are.
    if (hasIntroedRef.current || cents !== initialRef.current) {
      hasIntroedRef.current = true;
      animate(displayRef.current);
      return () => {
        cancelled = true;
        if (rafId !== null) cancelAnimationFrame(rafId);
      };
    }

    // Intro: wait for the viewport, then climb from zero.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !hasIntroedRef.current) {
          hasIntroedRef.current = true;
          animate(0);
          observer.disconnect();
        }
      },
      { threshold: 0.4 }
    );
    observer.observe(node);
    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
    // displayRef is a ref mirror of state — not a reactive dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cents, durationMs]);

  return (
    <span ref={ref} className={className}>
      {formatUsd(display)}
    </span>
  );
}
