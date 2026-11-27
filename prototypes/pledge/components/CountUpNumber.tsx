"use client";

import React, { useEffect, useRef, useState } from "react";

interface CountUpNumberProps {
  value: number;
  /** Animation length in ms once the element enters the viewport. Default 1200. */
  durationMs?: number;
  className?: string;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Plain-number twin of the debate prototype's CountUpUsd: animates 0 → value
 * the first time it scrolls into view, then snaps on subsequent changes so a
 * live vote increment doesn't replay the whole climb.
 */
export function CountUpNumber({ value, durationMs = 1200, className }: CountUpNumberProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [display, setDisplay] = useState<number>(value);
  const hasAnimatedRef = useRef(false);
  const initialValueRef = useRef(value);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // A post-mount change (live vote) must never wait on the viewport
    // observer — snap to it and retire the intro animation for good.
    if (prefersReducedMotion || hasAnimatedRef.current || value !== initialValueRef.current) {
      hasAnimatedRef.current = true;
      setDisplay(value);
      return;
    }

    let rafId: number | null = null;
    let cancelled = false;

    const startAnimation = () => {
      const start = performance.now();
      const tick = (now: number) => {
        if (cancelled) return;
        const t = Math.min(1, (now - start) / durationMs);
        setDisplay(Math.round(value * easeOutCubic(t)));
        if (t < 1) {
          rafId = requestAnimationFrame(tick);
        } else {
          hasAnimatedRef.current = true;
        }
      };
      setDisplay(0);
      rafId = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            observer.disconnect();
            startAnimation();
            break;
          }
        }
      },
      { threshold: 0.4 }
    );
    observer.observe(node);

    return () => {
      cancelled = true;
      observer.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [value, durationMs]);

  return (
    <span ref={ref} className={className}>
      {display.toLocaleString("en-US")}
    </span>
  );
}
