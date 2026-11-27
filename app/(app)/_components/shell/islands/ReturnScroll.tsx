"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { rememberLeaveScroll, takeReturnScroll } from "@/app/_shared/lib/returnScroll";

/** How long the restore keeps re-applying while sections stream in and grow the page. */
const HOLD_MS = 2500;
/** The glide: longer for a longer trip, within these bounds. */
const GLIDE_MIN_MS = 450;
const GLIDE_MAX_MS = 900;

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const STOP_ON = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/**
 * Puts a page back where the fan was when they opened the nominate flow, once
 * they close it (`_shared/lib/returnScroll`). Renders nothing.
 *
 * Saving happens as the shell leaves: a layout-effect cleanup (it runs before
 * the DOM goes and before Next scrolls the next route to the top) for a soft
 * navigation, `pagehide` for a full one. Restoring glides from the top to the
 * position (eased, by hand: native smooth scrolling aims at a page height that
 * is still growing as sections stream in, and stops short), then holds it for
 * the rest of a moment, since Next's own scroll-to-top can land late. Any input
 * from the fan hands the scroll back; reduced motion jumps. A deep link (`#id`,
 * `?f=`) is `PageEffects`' to land.
 */
export function ReturnScroll() {
  const pathname = usePathname();
  // The page being left, as of its last render: by the time the cleanup runs,
  // `window.location` may already show the next route.
  const pathRef = useRef(pathname ?? "/");
  useLayoutEffect(() => {
    pathRef.current = pathname ?? "/";
  }, [pathname]);

  useLayoutEffect(() => {
    const save = () => rememberLeaveScroll(pathRef.current, window.scrollY);
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("pagehide", save);
      save();
    };
  }, []);

  // Not cancelled by the effect's cleanup (a Strict Mode re-run would cancel the
  // restore it already consumed); it ends on its own, on input, or on a navigation.
  useEffect(() => {
    const path = window.location.pathname;
    const y = takeReturnScroll(path);
    if (y === null || window.location.hash || new URLSearchParams(window.location.search).has("f")) return;

    const from = window.scrollY;
    const start = performance.now();
    const glide = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : Math.min(GLIDE_MAX_MS, Math.max(GLIDE_MIN_MS, Math.abs(y - from) * 0.15));
    const until = start + Math.max(HOLD_MS, glide);
    let stopped = false;
    const stop = () => {
      stopped = true;
      for (const type of STOP_ON) window.removeEventListener(type, stop);
    };
    for (const type of STOP_ON) window.addEventListener(type, stop, { passive: true });

    const tick = () => {
      const now = performance.now();
      if (stopped || window.location.pathname !== path || now > until) return stop();
      const t = glide ? Math.min(1, (now - start) / glide) : 1;
      const at = Math.round(from + (y - from) * easeInOutCubic(t));
      if (Math.abs(window.scrollY - at) > 1) window.scrollTo(0, at);
      requestAnimationFrame(tick);
    };
    tick();
  }, []);

  return null;
}
