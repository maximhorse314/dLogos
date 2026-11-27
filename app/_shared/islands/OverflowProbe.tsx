"use client";

import { useEffect, useRef } from "react";

/**
 * Tells a CSS-only "More / Less" clamp whether its text really overflows —
 * the original measures it (`scrollHeight > clientHeight`); a server can only
 * guess from the length. Place it inside the `[data-clamp-root]` wrapper next
 * to the `[data-clamp]` element; it sets `data-overflow="true|false"` on the
 * root (re-measured on resize, and only while collapsed — an expanded clamp
 * never overflows). Until it runs, the markup's own length guess stands.
 * The clamp's children are observed too: a clipped box keeps its height
 * while what is inside it grows (an embed loading), so only they resize.
 */
export function OverflowProbe() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = ref.current?.closest<HTMLElement>("[data-clamp-root]");
    const text = root?.querySelector<HTMLElement>("[data-clamp]");
    if (!root || !text) return;
    const box = root.querySelector<HTMLInputElement>("input[type=checkbox]");
    const measure = () => {
      if (box?.checked) return;
      root.dataset.overflow = String(text.scrollHeight > text.clientHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    for (const child of Array.from(text.children)) observer.observe(child);
    return () => observer.disconnect();
  }, []);
  return <span ref={ref} hidden />;
}
