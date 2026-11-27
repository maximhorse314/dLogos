import type {
  NominationPageSection,
  NominationSectionId,
} from "./EditNominationLayoutModal";

/**
 * Read visibility for a given section id from the persisted page_config.
 * Returns `defaultVisible` when the id is not present (older config rows
 * that predate the section, or rows with no page_config at all).
 */
export function isSectionVisible(
  sections: NominationPageSection[] | undefined,
  id: NominationSectionId,
  defaultVisible: boolean,
): boolean {
  if (!sections?.length) return defaultVisible;
  const found = sections.find((s) => s.id === id);
  return found ? found.visible : defaultVisible;
}
