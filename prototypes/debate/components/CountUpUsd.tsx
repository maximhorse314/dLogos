"use client";

import React, { useEffect, useRef, useState } from "react";

interface CountUpUsdProps {
  /** Final value in cents. Component formats whole dollars only. */
  cents: number;
  /** Animation length in ms once the element enters the viewport. Default 1200. */
  durationMs?: number;
  /** Visibility threshold for IntersectionObserver. Default 0.4. */
  threshold?: number;
  /** Optional className applied to the wrapping <span>. */
  className?: string;
  /** Honor `prefers-reduced-motion` and skip the animation. Default true. */
  respectReducedMotion?: boolean;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function formatUsd(cents: number): string {
  const dollars = Math.round(cents / 100);
  return `$${dollars.toLocaleString("en-US")}`;
}

/**
 * Renders a USD amount that animates from $0 → target the first time the
 * element scrolls into view. Once animated, sits at the final value until
 * the `cents` prop changes (which restarts the climb). Uses rAF + an
 * IntersectionObserver, no libraries.
 */
export function CountUpUsd({
  cents,
  durationMs = 1200,
  threshold = 0.4,
  className,
  respectReducedMotion = true,
}: CountUpUsdProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [displayCents, setDisplayCents] = useState<number>(cents);
  const hasAnimatedForValueRef = useRef<number | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (cents === 0) {
      setDisplayCents(0);
      return;
    }

    const prefersReducedMotion =
      respectReducedMotion &&
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      setDisplayCents(cents);
      hasAnimatedForValueRef.current = cents;
      return;
    }

    // If we already animated to this value, don't replay.
    if (hasAnimatedForValueRef.current === cents) {
      setDisplayCents(cents);
      return;
    }

    let rafId: number | null = null;
    let cancelled = false;

    const startAnimation = () => {
      const start = performance.now();
      const tick = (now: number) => {
        if (cancelled) return;
        const elapsed = now - start;
        const t = Math.min(1, elapsed / durationMs);
        const eased = easeOutCubic(t);
        setDisplayCents(Math.round(cents * eased));
        if (t < 1) {
          rafId = requestAnimationFrame(tick);
        } else {
          hasAnimatedForValueRef.current = cents;
        }
      };
      setDisplayCents(0);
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
      { threshold }
    );

    observer.observe(node);

    return () => {
      cancelled = true;
      observer.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [cents, durationMs, threshold, respectReducedMotion]);

  return (
    <span ref={ref} className={className}>
      {formatUsd(displayCents)}
    </span>
  );
}
