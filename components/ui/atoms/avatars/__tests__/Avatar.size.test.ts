import { getNumericSize, getImageSizes } from "../Avatar";

/**
 * Regression tests for the `next/image` `sizes` derivation.
 *
 * The profile hero renders the speaker avatar with `size="size-36 sm:size-44"`
 * (144–176px). The original parser only understood `xs–xl` tokens, the
 * `size-[NNpx]` bracket form, and `w-NN`, so a unified `size-NN` string fell
 * through to the `md` fallback (`...48px...56px`). next/image then served a
 * ~50px source upscaled into a 176px ring — the "low quality speaker avatar"
 * bug. These tests pin the corrected behavior.
 */
describe("Avatar size parsing", () => {
  describe("getNumericSize", () => {
    it("maps design tokens", () => {
      expect(getNumericSize("xs")).toBe(24);
      expect(getNumericSize("xl")).toBe(64);
    });

    it("parses unified `size-NN` spacing utilities (1 = 4px)", () => {
      expect(getNumericSize("size-16")).toBe(64);
      expect(getNumericSize("size-36")).toBe(144);
      expect(getNumericSize("size-44")).toBe(176);
    });

    it("takes the largest value from responsive strings", () => {
      expect(getNumericSize("size-36 sm:size-44")).toBe(176);
    });

    it("parses arbitrary px values", () => {
      expect(getNumericSize("size-[80px]")).toBe(80);
      expect(getNumericSize("w-[120px]")).toBe(120);
    });

    it("still parses w-/h- spacing utilities", () => {
      expect(getNumericSize("w-20 h-20")).toBe(80);
    });

    it("returns null when no numeric hint is present", () => {
      expect(getNumericSize("rounded-full")).toBeNull();
    });
  });

  describe("getImageSizes", () => {
    it("derives full-resolution sizes from a responsive `size-NN` avatar", () => {
      const sizes = getImageSizes("size-36 sm:size-44");
      expect(sizes).toContain("176px");
      // The old bug silently emitted the md fallback for this input.
      expect(sizes).not.toContain("56px");
    });

    it("keeps token presets intact", () => {
      expect(getImageSizes("xl")).toContain("200px");
    });
  });
});
