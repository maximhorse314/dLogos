import { useRef, type TouchEvent } from "react";

/** How far a finger must travel sideways before it counts as a swipe. */
const MIN_DISTANCE = 40;

/**
 * Swipe left / right on a state-driven carousel (one that changes an index
 * rather than scrolling a track, so the browser gives it no swipe of its own).
 * Spread the handlers on the slide frame and give it `touch-action: pan-y`, so
 * a vertical drag still scrolls the page. A gesture counts only when it moved
 * more sideways than up or down; mouse and pen are left to the buttons.
 */
export function useHorizontalSwipe(onPrev: () => void, onNext: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0];
      start.current = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null;
    },
    onTouchEnd: (e: TouchEvent) => {
      const from = start.current;
      const t = e.changedTouches[0];
      start.current = null;
      if (!from || !t) return;
      const dx = t.clientX - from.x;
      if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) <= Math.abs(t.clientY - from.y)) return;
      if (dx < 0) onNext();
      else onPrev();
    },
    onTouchCancel: () => {
      start.current = null;
    },
  };
}
