import { resolveShareParam } from "../resolve";

describe("resolveShareParam", () => {
  it("resolves a known 2-char code", () => {
    expect(resolveShareParam("gd")).toEqual({
      type: "code",
      templateId: "guest_share",
      toneId: "default",
      code: "gd",
    });
  });

  it("resolves an 8-char hash", () => {
    expect(resolveShareParam("a3f8b2c1")).toEqual({ type: "hash", hash: "a3f8b2c1" });
  });

  it("resolves a custom slot code", () => {
    expect(resolveShareParam("c3")).toEqual({ type: "custom", slot: 3, code: "c3" });
  });

  it("returns null for junk", () => {
    expect(resolveShareParam("zzz")).toBeNull();
    expect(resolveShareParam("c0")).toBeNull();
    expect(resolveShareParam("c10")).toBeNull();
    expect(resolveShareParam("")).toBeNull();
  });
});
