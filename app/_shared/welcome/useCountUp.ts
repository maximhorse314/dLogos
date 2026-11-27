import { useEffect, useRef, useState } from "react";

/**
 * Counts up from 0 once, when the tile first appears. A number that changes mid-count (a live
 * count arriving) carries on from where it is; after the count has finished, a change moves
 * straight to the new value, since a stat that restarts its count reads as a glitch. Safe under
 * Strict Mode's double effect: the count is only "done" when a frame actually reaches the end.
 */
export function useCountUp(target: number, animate: boolean, duration = 1100): number {
  const [value, setValue] = useState(animate ? 0 : target);
  const shownRef = useRef(animate ? 0 : target);
  const doneRef = useRef(!animate);
  useEffect(() => {
    if (doneRef.current) {
      shownRef.current = target;
      setValue(target);
      return;
    }
    const from = shownRef.current;
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const next = Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3)));
      shownRef.current = next;
      setValue(next);
      if (p < 1) raf = requestAnimationFrame(tick);
      else doneRef.current = true;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}
