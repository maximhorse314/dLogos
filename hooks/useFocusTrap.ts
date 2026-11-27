import { useEffect, type RefObject } from "react";

const FOCUSABLE =
  "a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1'])";

/**
 * Keeps keyboard focus inside a modal layer that is not a Radix dialog (Radix does this itself). On open, focus
 * moves to the container (give it tabIndex={-1}), so no control wears a focus ring before a key is pressed. Tab and
 * Shift+Tab cycle through the layer's controls. On close, focus goes back to whatever had it before, usually the
 * button that opened the layer.
 */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active = true): void {
  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return undefined;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => !n.closest("[aria-hidden='true']"));
      const current = document.activeElement;
      if (items.length === 0) {
        e.preventDefault();
        el.focus({ preventScroll: true });
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const outside = !(current instanceof Node) || !el.contains(current);
      if (e.shiftKey && (outside || current === el || current === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (outside || current === el || current === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      if (before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, [ref, active]);
}
