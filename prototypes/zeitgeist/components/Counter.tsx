"use client";

import React, { useEffect, useRef, useState } from "react";

interface CounterProps {
  /** Final number to climb up to. */
  value: number;
  /** Animation duration in ms. */
  durationMs?: number;
  /** Optional formatter — default is locale-string + thousands separators. */
  format?: (n: number) => string;
  className?: string;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Generic integer count-up that animates 0 → value the first time the element
 * enters the viewport. Mirrors the debate prototype's CountUpUsd but unitless
 * so it works for vote counts, mention counts, etc.
 *
 * Animates once per value — won't replay when you scroll past and back.
 * Honors prefers-reduced-motion by rendering the final value with no anim.
 */
export function Counter({
  value,
  durationMs = 1200,
  format = (n) => Math.round(n).toLocaleString("en-US"),
  className = "",
}: CounterProps) {
  const [display, setDisplay] = useState(value);
  const ref = useRef<HTMLSpanElement | null>(null);
  const animatedForValueRef = useRef<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (animatedForValueRef.current === value) return;

    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      animatedForValueRef.current = value;
      setDisplay(value);
      return;
    }

    let rafId = 0;
    let startMs = 0;
    let stopped = false;

    const tick = (now: number) => {
      if (stopped) return;
      if (!startMs) startMs = now;
      const t = Math.min(1, (now - startMs) / durationMs);
      const eased = easeOutCubic(t);
      setDisplay(value * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        animatedForValueRef.current = value;
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && animatedForValueRef.current !== value) {
            setDisplay(0);
            startMs = 0;
            rafId = requestAnimationFrame(tick);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.4 }
    );
    observer.observe(el);

    return () => {
      stopped = true;
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [value, durationMs]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {format(display)}
    </span>
  );
}
