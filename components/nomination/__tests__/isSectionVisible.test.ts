import { isSectionVisible } from "../isSectionVisible";
import type { NominationPageSection } from "../EditNominationLayoutModal";

describe("isSectionVisible", () => {
  it("returns the default when sections is undefined", () => {
    expect(isSectionVisible(undefined, "context", true)).toBe(true);
    expect(isSectionVisible(undefined, "context", false)).toBe(false);
  });

  it("returns the default when sections is an empty array", () => {
    expect(isSectionVisible([], "context", true)).toBe(true);
  });

  it("returns the default when the id is not in the array", () => {
    const sections: NominationPageSection[] = [
      { id: "voices", visible: true, order: 1 },
    ];
    expect(isSectionVisible(sections, "context", false)).toBe(false);
    expect(isSectionVisible(sections, "context", true)).toBe(true);
  });

  it("returns the stored visibility when present (overrides default)", () => {
    const sections: NominationPageSection[] = [
      { id: "context", visible: false, order: 1 },
    ];
    expect(isSectionVisible(sections, "context", true)).toBe(false);
  });
});
