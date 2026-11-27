import {
  buildDefaultTitleSegments,
  GOLD_GRADIENT_FILL,
  PURPLE_GRADIENT_FILL,
} from "../draw-default";

describe("buildDefaultTitleSegments", () => {
  it("returns the tri-color 'Get X on Y' segments when customTitle is null", () => {
    const result = buildDefaultTitleSegments(null, "Elon Musk", "Lex Fridman");
    expect(result).toEqual([
      { text: "Get ", color: "#FFFFFF", bold: false },
      { text: "Elon Musk", color: GOLD_GRADIENT_FILL, bold: true },
      { text: " on ", color: "#FFFFFF", bold: false },
      { text: "Lex Fridman", color: PURPLE_GRADIENT_FILL, bold: true },
    ]);
  });

  it("returns the tri-color segments when customTitle is undefined", () => {
    const result = buildDefaultTitleSegments(undefined, "Guest", "Podcast");
    expect(result).toHaveLength(4);
    expect(result[0].text).toBe("Get ");
    expect(result[3].text).toBe("Podcast");
  });

  it("returns the tri-color segments when customTitle is empty string", () => {
    const result = buildDefaultTitleSegments("", "Guest", "Podcast");
    expect(result).toHaveLength(4);
    expect(result[0].text).toBe("Get ");
  });

  it("returns a single white-bold segment when customTitle is set", () => {
    const result = buildDefaultTitleSegments(
      "The Question Only Lex Can Ask",
      "Elon Musk",
      "Lex Fridman"
    );
    expect(result).toEqual([
      { text: "The Question Only Lex Can Ask", color: "#FFFFFF", bold: true },
    ]);
  });

  it("ignores guest/podcast names when customTitle is set", () => {
    const result = buildDefaultTitleSegments("Custom", "Ignored Guest", "Ignored Podcast");
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("Custom");
  });
});
