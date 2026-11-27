import { skeletonId } from "../../primitives/SectionSkeleton";
import { SkeletonFitStyle, type SkeletonFitVars } from "../../lib/skeletonFit";
import { ShelfSkeleton, type ShelfCard } from "./Shelf";

/**
 * THE RAILS FIT — a browse index's rails skeleton sized to the shelves the build rendered, with
 * the shared skeleton fit (`app/_shared/lib/skeletonFit.ts`, page playbook §5).
 *
 * How many shelves a page renders, and how tall each one is (its tallest card), comes from the
 * data: a category with enough rows earns a shelf, a two-line name or a "this month" line makes a
 * rail taller. The skeleton draws one slot for every shelf the page can render (`slots`), the
 * reference page's shown and the rest hidden; each slot's visibility and card height are
 * variables. The page's fit (a no-space boundary beside the rails) computes, from the same
 * deploy-tier reads the rails render from, which slots this build shows and their heights, and
 * writes only what differs from the reference. The page is built at deploy, so the fit sits inline
 * in the saved HTML next to the skeleton and the skeleton has the rails' size from the first paint.
 * A failed read at build makes both the rails and the fit per-request holes; until the fit lands
 * the skeleton is the reference page.
 */

/** The page root the fit's rule targets. */
export const RAILS_FIT_ROOT = "[data-browse-root]";
/** Each fit hole's `<style id>`, unique on the page: its rule applies once that `<style>` is in place (`fitRoot`). */
export const RAILS_FIT_ID = "fra";

const slotId = (i: number) => `r${i}`;
/** A slot's default card: the reference shelf's, the last one's past it. */
const cardAt = (reference: readonly ShelfCard[], i: number) => reference[Math.min(i, reference.length - 1)];

/** The rails' skeleton: `slots` shelves, the first `reference.length` shown with the reference cards. */
export function RailsSkeleton({ reference, slots }: { reference: readonly ShelfCard[]; slots: number }) {
  return (
    <div {...skeletonId("rails")} aria-hidden="true">
      {Array.from({ length: slots }, (_, i) => (
        <ShelfSkeleton key={i} card={cardAt(reference, i)} slot={{ id: slotId(i), shown: i < reference.length }} />
      ))}
    </div>
  );
}

/** The variables that fit the skeleton to the rendered shelves (each one's card height, in order). */
export function railsFitVars(reference: readonly ShelfCard[], slots: number, heights: readonly number[]): SkeletonFitVars {
  if (heights.length > slots) throw new Error(`rails fit: ${heights.length} shelves for ${slots} skeleton slots`);
  const vars: SkeletonFitVars = {};
  for (let i = 0; i < slots; i++) {
    const shown = i < heights.length;
    if (shown !== i < reference.length) vars[`--sk-d-${slotId(i)}`] = shown ? "block" : "none";
    const height = Math.round((heights[i] ?? 0) * 100) / 100;
    if (shown && height !== cardAt(reference, i).height) vars[`--sk-h-${slotId(i)}`] = height;
  }
  return vars;
}

/** The fit's output: a `<style>` on the page root, or nothing when the build matches the reference. */
export function RailsFitStyle({ reference, slots, heights }: { reference: readonly ShelfCard[]; slots: number; heights: readonly number[] }) {
  return <SkeletonFitStyle root={RAILS_FIT_ROOT} id={RAILS_FIT_ID} vars={railsFitVars(reference, slots, heights)} />;
}
