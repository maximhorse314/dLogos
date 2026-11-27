"use client";

import { useEffect, type RefObject } from "react";

/**
 * Publishes an element's height as a CSS custom property on that element, and keeps it
 * current as the content grows or shrinks.
 *
 * It exists for sticky columns that can be taller than the window. Plain
 * `position: sticky; top: X` pins the column's TOP, so a tall column hides its bottom for
 * good. With the height published, the stylesheet can stick at
 * `min(X, 100vh - var(--h) - gap)`: a column that fits sticks as before, and a tall one
 * scrolls with the page until its end shows. Before it measures (server render, no JS)
 * the variable is unset and the `var()` fallback keeps today's behaviour.
 */
export function usePublishedHeight(ref: RefObject<HTMLElement | null>, property: `--${string}`): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => el.style.setProperty(property, `${el.offsetHeight}px`);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [ref, property]);
}
