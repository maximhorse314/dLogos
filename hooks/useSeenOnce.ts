import { useEffect, useRef, type RefObject } from "react";

/**
 * Calls `onSeen` once, the first time the element is at least `threshold` in view. For "the fan saw this module"
 * analytics: a module below the fold is mounted long before anyone looks at it, so a mount is not a view.
 *
 * The callback is read from a ref, so an inline arrow never re-arms the observer. A tab that is hidden never
 * reports an intersection (g81), which is right for a view event.
 */
export function useSeenOnce(ref: RefObject<Element | null>, onSeen: () => void, threshold = 0.35): void {
  const callback = useRef(onSeen);
  callback.current = onSeen;
  const fired = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || fired.current || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (fired.current || !entries.some((e) => e.isIntersecting)) return;
        fired.current = true;
        observer.disconnect();
        callback.current();
      },
      { threshold }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, threshold]);
}
