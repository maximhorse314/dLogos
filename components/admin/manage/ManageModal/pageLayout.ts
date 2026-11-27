// components/admin/manage/ManageModal/pageLayout.ts
//
// Pure helpers for the Page-Layout card. No React; fully testable in isolation.
// Sources section identity from NOMINATION_SECTION_MANIFEST (the single registry).

import {
  NOMINATION_SECTION_MANIFEST,
  type NominationPageSection,
  type NominationSectionId,
  type NominationPageConfig,
} from "@/lib/nomination/sections";

const PINNED: NominationSectionId[] = NOMINATION_SECTION_MANIFEST
  .filter((e) => e.pinned)
  .map((e) => e.id);

const HIDDEN_FROM_LAYOUT: NominationSectionId[] = NOMINATION_SECTION_MANIFEST
  .filter((e) => e.hiddenFromLayout)
  .map((e) => e.id);

const ALL_IDS: NominationSectionId[] = NOMINATION_SECTION_MANIFEST.map((e) => e.id);

const DEFAULT_VISIBLE = new Map<NominationSectionId, boolean>(
  NOMINATION_SECTION_MANIFEST.map((e) => [e.id, e.defaultVisible]),
);
const MANIFEST_INDEX = new Map<NominationSectionId, number>(
  ALL_IDS.map((id, i) => [id, i]),
);

const isPinned = (id: NominationSectionId) => PINNED.includes(id);

/**
 * Reset section ORDER to the manifest default, preserving each row's current
 * visibility + title/subtitle overrides. (Pinned rows are already first in the
 * manifest, so this keeps them on top.)
 */
export function resetOrder(rows: NominationPageSection[]): NominationPageSection[] {
  return [...rows]
    .sort((a, b) => (MANIFEST_INDEX.get(a.id) ?? 0) - (MANIFEST_INDEX.get(b.id) ?? 0))
    .map((s, i) => ({ ...s, order: i + 1 }));
}

/**
 * Reset VISIBILITY to the manifest defaults, preserving order + title overrides.
 */
export function resetVisibility(rows: NominationPageSection[]): NominationPageSection[] {
  return rows.map((s) => ({ ...s, visible: DEFAULT_VISIBLE.get(s.id) ?? false }));
}

/**
 * Merges the saved page_config sections with the canonical manifest.
 * Pinned sections are always first, in manifest order.
 * Reorderable sections follow, sorted by saved order (falling back to manifest order).
 * Saved title/subtitle overrides are preserved.
 */
export function buildLayoutRows(
  config: NominationPageConfig | null | undefined,
): NominationPageSection[] {
  const saved = config?.sections ?? [];

  // Build a lookup of recognised saved entries by id.
  const savedById = new Map<NominationSectionId, NominationPageSection>();
  for (const s of saved) {
    if (ALL_IDS.includes(s.id)) savedById.set(s.id, s);
  }

  const defVis = (id: NominationSectionId): boolean =>
    NOMINATION_SECTION_MANIFEST.find((e) => e.id === id)?.defaultVisible ?? false;

  // Pinned sections — always first, in manifest order.
  const pinned: NominationPageSection[] = PINNED.map((id, i) => ({
    id,
    visible: savedById.get(id)?.visible ?? defVis(id),
    order: i + 1,
    // pinned rows don't carry title/subtitle overrides
  }));

  // Reorderable sections — sort by saved order, then re-base after pinned.
  const reorderableIds = ALL_IDS.filter((id) => !isPinned(id));
  const reorderable: NominationPageSection[] = reorderableIds
    .map((id) => {
      const fromSaved = savedById.get(id);
      const manifestOrder = NOMINATION_SECTION_MANIFEST.find((e) => e.id === id)!.order;
      return {
        id,
        visible: fromSaved?.visible ?? defVis(id),
        order: fromSaved?.order ?? manifestOrder,
        // Preserve any saved title/subtitle overrides so layout edits don't
        // clobber Task-6 heading edits.
        ...(fromSaved?.title != null ? { title: fromSaved.title } : {}),
        ...(fromSaved?.subtitle != null ? { subtitle: fromSaved.subtitle } : {}),
      };
    })
    .sort((a, b) => a.order - b.order)
    .map((s, i) => ({ ...s, order: pinned.length + i + 1 }));

  return [...pinned, ...reorderable];
}

/**
 * Toggle the `visible` flag on one section, returning a new array.
 */
export function toggleVisibility(
  rows: NominationPageSection[],
  id: NominationSectionId,
  visible: boolean,
): NominationPageSection[] {
  return rows.map((s) => (s.id === id ? { ...s, visible } : s));
}

/**
 * Find the nearest sibling in `dir` whose id is NOT hidden from layout.
 * Returns -1 when there is no such sibling.
 */
function visibleSiblingIndex(
  rows: NominationPageSection[],
  from: number,
  dir: "up" | "down",
): number {
  let i = dir === "up" ? from - 1 : from + 1;
  while (i >= 0 && i < rows.length) {
    if (!HIDDEN_FROM_LAYOUT.includes(rows[i].id)) return i;
    i = dir === "up" ? i - 1 : i + 1;
  }
  return -1;
}

/**
 * Move a reorderable section up or down past the nearest visible sibling.
 * No-ops when the section or its target is pinned, or when there is no sibling.
 * Returns a new array with re-based `order` values.
 */
export function moveSection(
  rows: NominationPageSection[],
  index: number,
  dir: "up" | "down",
): NominationPageSection[] {
  const target = visibleSiblingIndex(rows, index, dir);
  if (target === -1) return rows;
  if (isPinned(rows[index].id) || isPinned(rows[target].id)) return rows;

  const next = [...rows];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next.map((s, i) => ({ ...s, order: i + 1 }));
}

/**
 * Apply a drag-reordered list of the *reorderable, visible-in-layout* rows back
 * onto the full row set. Pinned rows stay first (manifest order); the dragged
 * rows follow in their new order; non-pinned rows hidden from the layout UI
 * (e.g. "saying") are preserved at the end so a reorder never drops them. Order
 * values are re-based across the whole result.
 */
export function applyReorder(
  rows: NominationPageSection[],
  reordered: NominationPageSection[],
): NominationPageSection[] {
  const pinned = rows.filter((s) => isPinned(s.id));
  const hiddenNonPinned = rows.filter(
    (s) => !isPinned(s.id) && HIDDEN_FROM_LAYOUT.includes(s.id),
  );
  return [...pinned, ...reordered, ...hiddenNonPinned].map((s, i) => ({
    ...s,
    order: i + 1,
  }));
}
