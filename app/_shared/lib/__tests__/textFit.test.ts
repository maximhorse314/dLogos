import { lineCount, textWidth } from "../textFit";

const SANS = { face: "sans" as const, weight: 400, size: 16 };

describe("textFit", () => {
  it("sums the face's advance widths, plus letter spacing", () => {
    const one = textWidth("a", SANS);
    expect(one).toBeGreaterThan(5);
    expect(textWidth("aaaa", SANS)).toBeCloseTo(one * 4);
    expect(textWidth("aaaa", { ...SANS, tracking: 1 })).toBeCloseTo(one * 4 + 4);
    expect(textWidth("a", { ...SANS, size: 32 })).toBeCloseTo(one * 2);
  });

  it("wraps at spaces, never inside a word, and breaks at newlines", () => {
    const word = textWidth("word", SANS);
    expect(lineCount("word word word", word * 3 + textWidth(" ", SANS) * 2, SANS)).toBe(1);
    expect(lineCount("word word word", word * 2 + textWidth(" ", SANS), SANS)).toBe(2);
    expect(lineCount("word word word", word, SANS)).toBe(3);
    expect(lineCount("averyveryverylongword", word, SANS)).toBe(1);
    expect(lineCount("word\nword", 1000, SANS)).toBe(2);
    expect(lineCount("", 100, SANS)).toBe(1);
  });

  it("picks the nearest measured weight", () => {
    expect(textWidth("Bold", { ...SANS, weight: 650 })).toBe(textWidth("Bold", { ...SANS, weight: 600 }));
  });
});
