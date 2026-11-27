import {
  DEFAULT_NOMINATION_SECTIONS,
  type NominationPageConfig,
  type NominationPageSection,
  type NominationSectionId,
} from "./EditNominationLayoutModal";

/**
 * Trim and normalize a heading override. Empty/whitespace becomes null
 * (i.e., "reset to default"). Caller passes the result into applySectionTitle.
 */
export function normalizeSectionTitle(input: string | null | undefined): string | null {
  if (input == null) return null;
  const trimmed = input.trim();
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * Pure helper that returns a NEW NominationPageConfig with `sectionId`'s
 * title set (when nextTitle is a non-empty string) or cleared (when null).
 *
 * Behavior:
 * - When the input config is null/empty, seeds from DEFAULT_NOMINATION_SECTIONS
 *   so subsequent saves carry the full section list (matches the existing
 *   EditNominationLayoutModal save shape).
 * - When the target section isn't in the saved sections, appends it at the
 *   end of the list with default visibility and a sequential order.
 * - Never mutates the input.
 */
export function applySectionTitle(
  config: NominationPageConfig | null,
  sectionId: NominationSectionId,
  nextTitle: string | null,
): NonNullable<NominationPageConfig> {
  return applySectionField(config, sectionId, "title", nextTitle);
}

/**
 * Mirror of `applySectionTitle` for the per-section subheading override.
 * See applySectionTitle for behavior — same shape, just targets `subtitle`.
 */
export function applySectionSubtitle(
  config: NominationPageConfig | null,
  sectionId: NominationSectionId,
  nextSubtitle: string | null,
): NonNullable<NominationPageConfig> {
  return applySectionField(config, sectionId, "subtitle", nextSubtitle);
}

function applySectionField(
  config: NominationPageConfig | null,
  sectionId: NominationSectionId,
  field: "title" | "subtitle",
  nextValue: string | null,
): NonNullable<NominationPageConfig> {
  const normalized = normalizeSectionTitle(nextValue);

  const baseSections: NominationPageSection[] =
    config?.sections && config.sections.length > 0
      ? config.sections.map((s) => ({ ...s }))
      : DEFAULT_NOMINATION_SECTIONS.map((s) => ({ ...s }));

  const idx = baseSections.findIndex((s) => s.id === sectionId);
  if (idx === -1) {
    const def = DEFAULT_NOMINATION_SECTIONS.find((d) => d.id === sectionId);
    const maxOrder = baseSections.reduce((m, s) => Math.max(m, s.order), 0);
    baseSections.push({
      id: sectionId,
      visible: def?.visible ?? true,
      order: maxOrder + 1,
      ...(normalized != null ? { [field]: normalized } : {}),
    });
  } else {
    const current = baseSections[idx];
    if (normalized == null) {
      const { [field]: _drop, ...rest } = current;
      baseSections[idx] = rest as NominationPageSection;
    } else {
      baseSections[idx] = { ...current, [field]: normalized };
    }
  }

  return { ...(config ?? {}), sections: baseSections };
}
