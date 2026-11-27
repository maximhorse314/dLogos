import { sanitizeSummary } from "../jobs/breakdown";

describe("sanitizeSummary", () => {
  it("trims and returns a normal summary", () => {
    expect(sanitizeSummary("  A tight recap.  ")).toBe("A tight recap.");
  });
  it("rejects non-strings and empties", () => {
    expect(sanitizeSummary(undefined)).toBeNull();
    expect(sanitizeSummary(42)).toBeNull();
    expect(sanitizeSummary("   ")).toBeNull();
  });
  it("caps at 1200 chars on a word boundary", () => {
    const long = "word ".repeat(400);
    const out = sanitizeSummary(long)!;
    expect(out.length).toBeLessThanOrEqual(1200);
    expect(out.endsWith("…")).toBe(true);
  });
});
