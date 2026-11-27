import { NominationSectionIdSchema } from "@/schemas/admin-ops";
import {
  NOMINATION_SECTION_MANIFEST,
  DEFAULT_NOMINATION_SECTIONS,
  defaultVisibilityFor,
  SECTION_LABELS,
  MANAGE_CONTENT_SECTION_IDS,
  resolveNominationSections,
} from "../sections";

const ENUM_IDS = NominationSectionIdSchema.options;

describe("nomination section manifest", () => {
  it("covers exactly the enum ids", () => {
    const manifestIds = NOMINATION_SECTION_MANIFEST.map((e) => e.id).sort();
    expect(manifestIds).toEqual([...ENUM_IDS].sort());
  });

  it("derives DEFAULT_NOMINATION_SECTIONS preserving id/visible/order", () => {
    // Pinned-first ordering preserved from the legacy defaults.
    expect(DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "context"))
      .toEqual({ id: "context", visible: true, order: 5 });
    expect(DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "topics_carousel"))
      .toEqual({ id: "topics_carousel", visible: false, order: 1 });
  });

  it("defaultVisibilityFor matches the manifest", () => {
    expect(defaultVisibilityFor("context")).toBe(true);
    expect(defaultVisibilityFor("share")).toBe(false);
  });

  it("labels match the legacy SECTION_LABELS", () => {
    expect(SECTION_LABELS.context).toBe("Context (Why it matters)");
    expect(SECTION_LABELS.shape).toBe("Topics and Questions");
  });

  it("maps the 5 content sections to registry ids in manifest (page) order", () => {
    expect(MANAGE_CONTENT_SECTION_IDS).toEqual([
      "why_this_matters",
      "embedded_media",
      "catalysts",
      "updates",
      "topics_questions",
    ]);
  });
});

describe("resolveNominationSections", () => {
  it("drops a section the saved config lists twice, keeping the first", () => {
    // The live nomination page served two <section id="related"> blocks off a
    // page_config that listed it twice — 169 duplicate elements and a duplicate
    // DOM id, which the #hash anchor and data-section-ref-key both key off.
    const resolved = resolveNominationSections([
      { id: "related", visible: true, order: 1 },
      { id: "context", visible: false, order: 2 },
      { id: "related", visible: false, order: 3 },
    ]);

    const related = resolved.filter((s) => s.id === "related");
    expect(related).toHaveLength(1);
    expect(related[0].visible).toBe(true);
    expect(resolved.findIndex((s) => s.id === "related"))
      .toBeLessThan(resolved.findIndex((s) => s.id === "context"));
  });

  it("still fills in sections the saved config omits", () => {
    const resolved = resolveNominationSections([{ id: "related", visible: true, order: 1 }]);
    expect(resolved.map((s) => s.id).sort()).toEqual([...ENUM_IDS].sort());
  });
});
