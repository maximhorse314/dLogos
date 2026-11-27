import { normalizeXHandle } from "@/utils/utils";

describe("normalizeXHandle", () => {
  it("strips leading @, trims, and lowercases", () => {
    expect(normalizeXHandle("@Saylor")).toBe("saylor");
    expect(normalizeXHandle("  @MichaelSaylor ")).toBe("michaelsaylor");
    expect(normalizeXHandle("saylor")).toBe("saylor");
    expect(normalizeXHandle("@@saylor")).toBe("saylor");
  });
  it("returns empty string for null/empty", () => {
    expect(normalizeXHandle(null)).toBe("");
    expect(normalizeXHandle(undefined)).toBe("");
    expect(normalizeXHandle("@")).toBe("");
  });
});
