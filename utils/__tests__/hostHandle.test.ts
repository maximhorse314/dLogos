import { normalizeHostHandle } from "@/utils/hostHandle";

describe("normalizeHostHandle", () => {
  it("normalizes a bare handle to @handle", () => {
    expect(normalizeHostHandle("dwarkesh")).toBe("@dwarkesh");
    expect(normalizeHostHandle("@dwarkesh")).toBe("@dwarkesh");
  });

  it("extracts handle from x.com / twitter.com URLs", () => {
    expect(normalizeHostHandle("https://x.com/dwarkesh")).toBe("@dwarkesh");
    expect(normalizeHostHandle("http://www.twitter.com/dwarkesh")).toBe("@dwarkesh");
    expect(normalizeHostHandle("x.com/@dwarkesh")).toBe("@dwarkesh");
  });

  it("preserves dlogos.xyz URLs as full URLs", () => {
    expect(normalizeHostHandle("https://dlogos.xyz/dwarkesh")).toBe("https://dlogos.xyz/dwarkesh");
    expect(normalizeHostHandle("dlogos.xyz/dwarkesh")).toBe("https://dlogos.xyz/dwarkesh");
  });

  it("returns null for invalid input", () => {
    expect(normalizeHostHandle("")).toBeNull();
    expect(normalizeHostHandle("   ")).toBeNull();
    expect(normalizeHostHandle("not a handle!@#")).toBeNull();
  });
});
