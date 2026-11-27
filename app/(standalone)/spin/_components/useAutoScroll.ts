import { useEffect, type RefObject } from "react";

interface AutoScrollOptions {
  axis: "x" | "y";
  /** 1 moves the content toward the end of the axis (right, or down); -1 toward the start (left, or up). */
  direction: 1 | -1;
  /** Pixels per second. */
  speed: number;
  /** Do not drift at all: a search is showing, or the fan asked for less motion. */
  still: boolean;
  /** Re-arm when the content changes. */
  contentKey: string | number;
}

/**
 * A scroller that drifts on its own and still belongs to the hand. It is a
 * REAL scroll container, so a thumb, a trackpad or a wheel moves it; this only
 * nudges its scroll position every frame. Any touch, wheel or hover takes
 * over, and it picks up again from wherever it was left.
 *
 * The container's first child must be one copy of the content and its second
 * child an identical copy: the drift wraps by exactly one copy's length, which
 * is what makes it endless in both directions.
 *
 * Animation frames are fine here (unlike the machine's phases): nothing
 * depends on this finishing, and a hidden tab has nobody to scroll for.
 */
export function useAutoScroll(ref: RefObject<HTMLElement | null>, { axis, direction, speed, still, contentKey }: AutoScrollOptions) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const get = () => (axis === "x" ? el.scrollLeft : el.scrollTop);
    const set = (v: number) => {
      if (axis === "x") el.scrollLeft = v;
      else el.scrollTop = v;
    };
    if (still) {
      set(0);
      return undefined;
    }
    const copyLength = () => {
      const first = el.firstElementChild as HTMLElement | null;
      return first ? (axis === "x" ? first.offsetWidth : first.offsetHeight) : 0;
    };
    const maxScroll = () => (axis === "x" ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight);

    let pos = direction === 1 ? copyLength() : 0;
    set(pos);
    let holdUntil = 0;
    let hovering = false;
    let last = performance.now();
    let raf = 0;

    const hold = () => {
      holdUntil = performance.now() + 2200;
    };
    const enter = (e: PointerEvent) => {
      if (e.pointerType === "mouse") hovering = true;
    };
    const leave = () => {
      hovering = false;
    };
    const step = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const length = copyLength();
      if (length > 0) {
        if (now < holdUntil || hovering) {
          // The hand has it. Follow, and keep it endless at the hard edges.
          pos = get();
          if (pos <= 0) pos += length;
          else if (pos >= maxScroll() - 1) pos -= length;
          if (pos !== get()) set(pos);
        } else {
          pos -= (direction * speed * dt) / 1000;
          if (pos <= 0) pos += length;
          else if (pos >= length) pos -= length;
          set(pos);
        }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    el.addEventListener("pointerdown", hold);
    el.addEventListener("touchstart", hold, { passive: true });
    el.addEventListener("touchmove", hold, { passive: true });
    el.addEventListener("wheel", hold, { passive: true });
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointerdown", hold);
      el.removeEventListener("touchstart", hold);
      el.removeEventListener("touchmove", hold);
      el.removeEventListener("wheel", hold);
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
    };
  }, [ref, axis, direction, speed, still, contentKey]);
}
