import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/*
 * The landing's motion hooks — `prototypes/delphi-landing/components/hooks.ts`, copied (a UI hook in
 * a Pages feature folder is copied, not imported). Consumed by the client islands beside this file.
 */

const noopSubscribe = () => () => {};
// Read on the client only; the server (and hydration) render as if observed / motion allowed.
const lacksObserver = () => typeof IntersectionObserver === "undefined";
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const onServer = () => false;

/**
 * IntersectionObserver reveal — returns [ref, inView]. Fires once, slightly
 * BEFORE the element enters (rootMargin) so fast scrollers never land on a
 * still-hidden section.
 */
export function useReveal<T extends HTMLElement>(threshold = 0.06) {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);
  // Without IntersectionObserver there is nothing to wait for: shown once on the client.
  const noObserver = useSyncExternalStore(noopSubscribe, lacksObserver, onServer);

  useEffect(() => {
    const el = ref.current;
    if (!el || noObserver) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          obs.disconnect();
        }
      },
      { threshold, rootMargin: "0px 0px 140px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold, noObserver]);

  return [ref, seen || noObserver] as const;
}

const SCRAMBLE_GLYPHS = "0123456789";

/**
 * The stat chips settle onto their number through a digit scramble.
 * Returns the display string; starts when `start` flips true.
 */
export function useScramble(target: number, start: boolean, durationMs = 900): string {
  const formatted = target.toLocaleString("en-US");
  const [display, setDisplay] = useState(() => formatted.replace(/\d/g, "0"));
  const done = useRef(false);
  // Under reduced motion the number shows as soon as `start` flips, with no scramble.
  const reduced = useSyncExternalStore(noopSubscribe, prefersReducedMotion, onServer);

  useEffect(() => {
    if (!start || done.current || reduced) return;
    let raf = 0;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startedAt) / durationMs);
      // Left-to-right settle: digits lock in as progress passes their index.
      const chars = formatted.split("");
      const lockCount = Math.floor(t * chars.length);
      const next = chars
        .map((ch, i) => {
          if (!/\d/.test(ch)) return ch;
          if (i <= lockCount || t === 1) return ch;
          return SCRAMBLE_GLYPHS[Math.floor(Math.random() * SCRAMBLE_GLYPHS.length)];
        })
        .join("");
      setDisplay(next);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        done.current = true;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [start, formatted, durationMs, reduced]);

  return start && reduced ? formatted : display;
}

/**
 * Cycles through `count` items every `intervalMs`. Returns the active index.
 * Holds at 0 under prefers-reduced-motion: the cycle re-plays an entrance
 * animation, so it counts as motion.
 */
export function useRotator(count: number, intervalMs = 4200): number {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (count <= 1) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % count), intervalMs);
    return () => window.clearInterval(id);
  }, [count, intervalMs]);
  return index;
}
