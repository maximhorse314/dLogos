// Mock utils/auth to prevent Supabase client instantiation during module load
// (EditNominationLayoutModal imports getFEAccessToken which triggers createClient)
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: jest.fn().mockResolvedValue("mock-token"),
}));

import { applySectionTitle, applySectionSubtitle, normalizeSectionTitle } from "../sectionTitleHelpers";
import {
  DEFAULT_NOMINATION_SECTIONS,
  type NominationPageConfig,
} from "../EditNominationLayoutModal";

describe("normalizeSectionTitle", () => {
  it("returns null for empty/whitespace input", () => {
    expect(normalizeSectionTitle("")).toBeNull();
    expect(normalizeSectionTitle("   ")).toBeNull();
    expect(normalizeSectionTitle("\n\t")).toBeNull();
  });

  it("trims and returns non-empty input", () => {
    expect(normalizeSectionTitle("  Hello  ")).toBe("Hello");
    expect(normalizeSectionTitle("Title")).toBe("Title");
  });

  it("returns null for null input", () => {
    expect(normalizeSectionTitle(null)).toBeNull();
  });
});

describe("applySectionTitle", () => {
  it("seeds from DEFAULT_NOMINATION_SECTIONS when config is null", () => {
    const next = applySectionTitle(null, "context", "Custom Heading");
    const ctx = next.sections!.find((s) => s.id === "context")!;
    expect(ctx.title).toBe("Custom Heading");
    // Other sections from DEFAULT_NOMINATION_SECTIONS should still be present
    expect(next.sections!.length).toBe(DEFAULT_NOMINATION_SECTIONS.length);
  });

  it("seeds from DEFAULT_NOMINATION_SECTIONS when config has no sections", () => {
    const next = applySectionTitle({}, "voices", "Voices Custom");
    expect(next.sections!.find((s) => s.id === "voices")!.title).toBe("Voices Custom");
  });

  it("seeds from DEFAULT_NOMINATION_SECTIONS when config has undefined sections", () => {
    const next = applySectionTitle({ sections: undefined }, "context", "Custom");
    const ctx = next.sections!.find((s) => s.id === "context")!;
    expect(ctx.title).toBe("Custom");
    expect(next.sections!.length).toBe(DEFAULT_NOMINATION_SECTIONS.length);
  });

  it("sets title on an existing section without disturbing order/visible", () => {
    const config: NominationPageConfig = {
      sections: [
        { id: "context", visible: false, order: 5 },
        { id: "voices", visible: true, order: 6 },
      ],
    };
    const next = applySectionTitle(config, "context", "New Heading");
    const ctx = next.sections!.find((s) => s.id === "context")!;
    expect(ctx.title).toBe("New Heading");
    expect(ctx.visible).toBe(false);
    expect(ctx.order).toBe(5);
    // Untouched section stays intact
    expect(next.sections!.find((s) => s.id === "voices")).toEqual({
      id: "voices",
      visible: true,
      order: 6,
    });
  });

  it("clears the title when nextTitle is null", () => {
    const config: NominationPageConfig = {
      sections: [{ id: "context", visible: true, order: 3, title: "Old" }],
    };
    const next = applySectionTitle(config, "context", null);
    expect(next.sections!.find((s) => s.id === "context")!.title).toBeUndefined();
  });

  it("normalizes whitespace input to a reset", () => {
    const config: NominationPageConfig = {
      sections: [{ id: "context", visible: true, order: 3, title: "Old" }],
    };
    const next = applySectionTitle(config, "context", "   ");
    expect(next.sections!.find((s) => s.id === "context")!.title).toBeUndefined();
  });

  it("does not mutate the input config", () => {
    const config: NominationPageConfig = {
      sections: [{ id: "context", visible: true, order: 3 }],
    };
    const snapshot = JSON.parse(JSON.stringify(config));
    applySectionTitle(config, "context", "Changed");
    expect(config).toEqual(snapshot);
  });

  it("appends the section if it isn't yet in saved config", () => {
    const config: NominationPageConfig = {
      sections: [{ id: "voices", visible: true, order: 1 }],
    };
    const next = applySectionTitle(config, "context", "New");
    const ctx = next.sections!.find((s) => s.id === "context")!;
    expect(ctx.title).toBe("New");
    expect(ctx.visible).toBe(true);
    // Should be appended after voices, with order > existing
    expect(ctx.order).toBeGreaterThan(1);
  });

  it("preserves top-level page_config fields (hidden, activity_feed_speed) when setting a title", () => {
    // RED → GREEN: before the fix, applySectionField returned { sections: baseSections }
    // which DROPPED hidden and activity_feed_speed, silently un-hiding the page on save.
    const config: NominationPageConfig = {
      hidden: true,
      activity_feed_speed: 45,
      sections: [{ id: "context", visible: true, order: 1 }],
    };
    const next = applySectionTitle(config, "context", "X");
    expect(next.hidden).toBe(true);
    expect(next.activity_feed_speed).toBe(45);
    expect(next.sections!.find((s) => s.id === "context")!.title).toBe("X");
  });

  it("preserves top-level page_config fields when setting a subtitle", () => {
    const config: NominationPageConfig = {
      hidden: true,
      activity_feed_speed: 45,
      sections: [{ id: "context", visible: true, order: 1 }],
    };
    const next = applySectionSubtitle(config, "context", "Sub");
    expect(next.hidden).toBe(true);
    expect(next.activity_feed_speed).toBe(45);
    expect(next.sections!.find((s) => s.id === "context")!.subtitle).toBe("Sub");
  });

  it("preserves top-level page_config fields even when config starts null", () => {
    // When null, no top-level fields to preserve — should still return a valid config.
    const next = applySectionTitle(null, "context", "Title");
    expect(next.sections!.find((s) => s.id === "context")!.title).toBe("Title");
  });
});
