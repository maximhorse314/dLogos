import { firstChar, getInitials, initialsFromName } from "../utils";

describe("firstChar", () => {
  it("returns a whole character, never half a surrogate pair", () => {
    const flag = "🇪🇹 Abiy";
    expect(firstChar(flag)).toBe("🇪");
    // A lone surrogate is exactly what caused the SSR "" vs client "�" mismatch.
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(firstChar(flag))).toBe(false);
    expect(firstChar("Maya")).toBe("M");
    expect(firstChar("")).toBe("");
    expect(firstChar(undefined)).toBe("");
  });

  it("keeps the initials helpers code-point safe", () => {
    expect(getInitials("😀 Chen")).toBe("😀C");
    expect(initialsFromName("Maya 🚀")).toBe("M🚀");
    expect(getInitials("Maya Chen")).toBe("MC");
  });
});
