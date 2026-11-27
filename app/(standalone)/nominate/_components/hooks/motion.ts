import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** Flight time. The commit timer below runs on the same number. */
export const FLIGHT_MS = 620;

export interface FlierState {
  src: string;
  fallback: string;
  shape: "face" | "plate";
  /** Where it starts, in viewport coordinates. */
  from: { top: number; left: number; width: number; height: number };
  /** Where it lands, as a delta plus a scale. */
  to: { dx: number; dy: number; scale: number };
  /** Set on the frame after mount, which is what starts the transition. */
  launched: boolean;
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void): () => void {
  const mq = window.matchMedia(REDUCED_MOTION);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** The viewer's reduced-motion setting, followed live. The server (and hydration) render as if motion were allowed. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false
  );
}

/**
 * The tile's flight from a rail into its socket.
 *
 * A clone is measured off the tile, mounted at the tile's own viewport rect,
 * then transformed to the socket's rect on the next frame so the transition
 * has two states to interpolate between. The real selection commits on a
 * TIMER, never on transitionend: a hidden or backgrounded tab pauses the
 * transition and the event never arrives, which would strand the flow with a
 * clone frozen mid-air and no way forward (g50).
 *
 * Under reduced motion there is no flight at all. The commit runs
 * synchronously and no clone is ever mounted.
 */
export function useFlier(reduced: boolean) {
  const [flier, setFlier] = useState<FlierState | null>(null);
  const timers = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const fly = useCallback(
    (
      fromEl: Element | null,
      toEl: Element | null,
      art: { src: string; fallback: string; shape: "face" | "plate" },
      commit: () => void
    ) => {
      if (reduced || !fromEl || !toEl) {
        commit();
        return;
      }

      const from = fromEl.getBoundingClientRect();
      const to = toEl.getBoundingClientRect();
      if (from.width === 0 || to.width === 0) {
        commit();
        return;
      }

      const scale = to.width / from.width;
      setFlier({
        src: art.src,
        fallback: art.fallback,
        shape: art.shape,
        from: { top: from.top, left: from.left, width: from.width, height: from.height },
        // Scaling happens about the clone's centre, so the delta is measured
        // centre to centre rather than corner to corner.
        to: {
          dx: to.left + to.width / 2 - (from.left + from.width / 2),
          dy: to.top + to.height / 2 - (from.top + from.height / 2),
          scale,
        },
        launched: false,
      });

      clearTimers();
      // Two frames: one to mount at the start rect, one to apply the end
      // transform. A single frame occasionally coalesces into one paint and
      // the clone teleports.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setFlier((f) => (f ? { ...f, launched: true } : f)));
      });
      timers.current.push(window.setTimeout(commit, FLIGHT_MS));
      timers.current.push(window.setTimeout(() => setFlier(null), FLIGHT_MS + 90));
    },
    [reduced, clearTimers]
  );

  return { flier, fly };
}

/**
 * Digit scramble, settling left to right. Lifted in shape from the landing
 * prototype's stat chips so the two surfaces count the same way.
 */
export function useScramble(target: number, start: boolean, durationMs = 850): string {
  const formatted = target.toLocaleString("en-US");
  const [display, setDisplay] = useState(formatted);
  const done = useRef(false);
  // Under reduced motion the number shows as soon as `start` flips, with no scramble.
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!start || done.current || reduced) return;
    let raf = 0;
    const startedAt = performance.now();
    const chars = formatted.split("");
    const tick = (now: number) => {
      const t = Math.min(1, (now - startedAt) / durationMs);
      const lockCount = Math.floor(t * chars.length);
      setDisplay(
        chars
          .map((ch, i) => {
            if (!/\d/.test(ch)) return ch;
            if (i <= lockCount || t === 1) return ch;
            return String(Math.floor(Math.random() * 10));
          })
          .join("")
      );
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
 * Twelve spark vectors, fixed rather than random: Math.random() in a render
 * path gives the server and the client different values and bails hydration
 * (g19). Alternating gold and violet, uneven radii so the burst is not a
 * clock face.
 */
export const SPARKS = [
  { dx: -186, dy: -104, delay: 0, gold: true },
  { dx: 172, dy: -122, delay: 40, gold: false },
  { dx: -142, dy: 96, delay: 20, gold: false },
  { dx: 158, dy: 84, delay: 60, gold: true },
  { dx: -238, dy: -14, delay: 80, gold: true },
  { dx: 226, dy: 22, delay: 30, gold: false },
  { dx: -74, dy: -168, delay: 100, gold: false },
  { dx: 92, dy: -152, delay: 50, gold: true },
  { dx: -96, dy: 152, delay: 70, gold: true },
  { dx: 68, dy: 164, delay: 90, gold: false },
  { dx: -204, dy: 62, delay: 110, gold: false },
  { dx: 198, dy: -62, delay: 10, gold: true },
] as const;
