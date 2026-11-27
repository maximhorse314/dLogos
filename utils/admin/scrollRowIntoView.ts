// utils/admin/scrollRowIntoView.ts
//
// Shared "bring the just-added row into a comfortable position" scroll, used by
// RowListEditor so BOTH the manage modal and the seed review step get the exact
// same add-new scroll behavior (the primitive owns it, not each modal).
//
// Positions the target ~32% from the top, but ONLY when it's actually awkward —
// cut off near the top (or above) OR sitting in the lower ~30% of the scroll
// area. A row already in the comfortable band is left alone.

function getScrollParent(el: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = el.parentElement;
  while (node) {
    const oy = getComputedStyle(node).overflowY;
    if ((oy === "auto" || oy === "scroll") && node.scrollHeight > node.clientHeight) return node;
    node = node.parentElement;
  }
  return null;
}

/**
 * Smoothly scroll `target` into a comfortable position within its scroll parent.
 * Two RAFs let React commit + lay out the new row before we measure it.
 */
export function scrollRowIntoView(target: HTMLElement | null | undefined): void {
  if (!target) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const scroller = getScrollParent(target);
      if (!scroller) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      const sRect = scroller.getBoundingClientRect();
      const offsetTop = target.getBoundingClientRect().top - sRect.top; // px from top of scroller
      const comfortableMin = sRect.height * 0.12; // above this = cut off near the top
      const comfortableMax = sRect.height * 0.7; // below this = lower 30%
      if (offsetTop < comfortableMin || offsetTop > comfortableMax) {
        const desired = sRect.height * 0.32; // a bit above the middle
        scroller.scrollBy({ top: offsetTop - desired, behavior: "smooth" });
      }
    }),
  );
}
