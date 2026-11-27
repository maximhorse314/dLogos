// Generic page-section-manifest machinery shared by every surface that models
// its page_config as "visible/order/title/subtitle per section, merged with a
// canonical manifest" (lib/podcast/sections.ts, lib/profile/sections.ts — and,
// candidate for a future pass, lib/nomination/sections.ts). Each surface module
// stays a thin, name-preserving wrapper: declare a manifest, call
// `createSectionManifestHelpers`, re-export its members under the surface's
// existing function names. No behavior differs from before this extraction —
// see the two call sites for the manifest shape each supplies.

export interface SectionManifestEntry<Id extends string> {
  id: Id;
  label: string;
  defaultOrder: number;
  defaultVisible: boolean;
  /** The section renders no heading of its own (e.g. the Kairon band), so the Layout card offers no title fields. */
  noHeading?: boolean;
}

export type LayoutSection<Id extends string> = {
  id: Id;
  visible: boolean;
  order: number;
  // Admin heading overrides (Layout card). Absent → the page uses the default.
  title?: string;
  subtitle?: string;
};

type StoredSection = { id?: unknown; title?: unknown; subtitle?: unknown };

/**
 * A section's subtitle given the admin override (`sectionSubtitleOverride`): undefined keeps the default, a
 * cleared override (null) shows none.
 */
export function subtitleOr(override: string | null | undefined, fallback: string): string {
  return override === undefined ? fallback : override ?? "";
}

export function createSectionManifestHelpers<Id extends string>(manifest: SectionManifestEntry<Id>[]) {
  const knownIds = new Set<string>(manifest.map((e) => e.id));
  const labelById = new Map<string, string>(manifest.map((e) => [e.id, e.label]));

  function label(id: string): string {
    return labelById.get(id) ?? id;
  }

  const headingless = new Set<string>(manifest.filter((e) => e.noHeading).map((e) => e.id));
  function hasHeading(id: string): boolean {
    return !headingless.has(id);
  }

  // Merge stored page_config.sections with the manifest: keep stored visible/order +
  // any title/subtitle overrides, append any manifest section missing from the stored
  // list (so new sections show up), drop unknown ids, and return sorted by order.
  function buildLayoutRows(stored: unknown): LayoutSection<Id>[] {
    const byId = new Map<string, { visible: boolean; order: number; title?: string; subtitle?: string }>();
    if (Array.isArray(stored)) {
      for (const s of stored) {
        const o = s as { id?: unknown; visible?: unknown; order?: unknown; title?: unknown; subtitle?: unknown };
        if (typeof o.id === "string" && knownIds.has(o.id)) {
          byId.set(o.id, {
            visible: o.visible !== false,
            order: typeof o.order === "number" ? o.order : 999,
            ...(typeof o.title === "string" && o.title.trim() ? { title: o.title } : {}),
            ...(typeof o.subtitle === "string" && o.subtitle.trim() ? { subtitle: o.subtitle } : {}),
          });
        }
      }
    }
    const rows: LayoutSection<Id>[] = manifest.map((e) => {
      const stored = byId.get(e.id);
      return {
        id: e.id,
        visible: stored ? stored.visible : e.defaultVisible,
        order: stored ? stored.order : e.defaultOrder,
        ...(stored?.title ? { title: stored.title } : {}),
        ...(stored?.subtitle ? { subtitle: stored.subtitle } : {}),
      };
    });
    rows.sort((a, b) => a.order - b.order);
    // Re-pack order to 0..n so up/down moves stay contiguous.
    return rows.map((r, i) => ({ ...r, order: i }));
  }

  // ── Section heading overrides (read side, used by the rendered page) ──
  // `sections` is the raw page_config.sections array. Returns the admin override
  // if present, else the section's default label.
  function sectionTitle(sections: unknown, id: string): string {
    const found = Array.isArray(sections)
      ? (sections as StoredSection[]).find((s) => s?.id === id)
      : undefined;
    const override = typeof found?.title === "string" ? found.title.trim() : "";
    return override || (labelById.get(id) ?? id);
  }
  function sectionSubtitle(sections: unknown, id: string): string | null {
    const found = Array.isArray(sections)
      ? (sections as StoredSection[]).find((s) => s?.id === id)
      : undefined;
    const override = typeof found?.subtitle === "string" ? found.subtitle.trim() : "";
    return override || null;
  }

  // Override-only helpers — return the stored value if non-blank, else `undefined`.
  // These differ from sectionTitle/Subtitle in that they do NOT fall back to the
  // manifest label. Components use these with `??` so their own richer hardcoded
  // default wins when no admin override is set.
  function sectionTitleOverride(sections: unknown, id: string): string | undefined {
    const found = Array.isArray(sections)
      ? (sections as StoredSection[]).find((s) => s?.id === id)
      : undefined;
    const v = typeof found?.title === "string" ? found.title.trim() : "";
    return v || undefined;
  }
  function sectionSubtitleOverride(sections: unknown, id: string): string | null | undefined {
    const found = Array.isArray(sections)
      ? (sections as StoredSection[]).find((s) => s?.id === id)
      : undefined;
    if (!found) return undefined;           // section not found → no opinion
    if (typeof found.subtitle !== "string") return undefined;  // not set → no opinion
    const v = found.subtitle.trim();
    return v || null;                       // blank stored value → explicit null (clear it)
  }

  /** Reset section ORDER to the manifest default, preserving current visibility and title/subtitle overrides. */
  function resetOrder(sections: LayoutSection<Id>[]): LayoutSection<Id>[] {
    const byId = new Map(sections.map((s) => [s.id, s]));
    return manifest.map((e, i) => {
      const prev = byId.get(e.id);
      return {
        id: e.id,
        visible: prev ? prev.visible : e.defaultVisible,
        order: i,
        ...(prev?.title ? { title: prev.title } : {}),
        ...(prev?.subtitle ? { subtitle: prev.subtitle } : {}),
      };
    });
  }

  /** Reset section VISIBILITY to the manifest defaults, preserving current order. */
  function resetVisibility(sections: LayoutSection<Id>[]): LayoutSection<Id>[] {
    const defVis = new Map(manifest.map((e) => [e.id, e.defaultVisible]));
    return sections.map((s) => ({ ...s, visible: defVis.get(s.id) ?? true }));
  }

  /** Clear all title/subtitle overrides, preserving id/visible/order. */
  function resetTitles(sections: LayoutSection<Id>[]): LayoutSection<Id>[] {
    return sections.map((s) => ({ id: s.id, visible: s.visible, order: s.order }));
  }

  return {
    label,
    hasHeading,
    buildLayoutRows,
    sectionTitle,
    sectionSubtitle,
    sectionTitleOverride,
    sectionSubtitleOverride,
    resetOrder,
    resetVisibility,
    resetTitles,
  };
}
