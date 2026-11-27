import { resolveFirstReachableImageUrl } from "../resolveOgImageUrl";

describe("resolveFirstReachableImageUrl", () => {
  const FALLBACK = "https://dlogos.xyz/logo_meta.jpg";

  it("returns the first non-empty candidate, optimistically (no existence check)", async () => {
    const url = await resolveFirstReachableImageUrl(
      ["https://cdn/a.jpg", "https://cdn/b.jpg"],
      FALLBACK,
    );
    expect(url).toBe("https://cdn/a.jpg");
  });

  it("skips null / undefined / empty candidates and returns the next one", async () => {
    const url = await resolveFirstReachableImageUrl(
      [null, undefined, "", "https://cdn/gd.jpg"],
      FALLBACK,
    );
    expect(url).toBe("https://cdn/gd.jpg");
  });

  it("returns the fallback when no candidates are given", async () => {
    const url = await resolveFirstReachableImageUrl([], FALLBACK);
    expect(url).toBe(FALLBACK);
  });

  it("returns the fallback when every candidate is null / undefined / empty", async () => {
    const url = await resolveFirstReachableImageUrl([null, undefined, ""], FALLBACK);
    expect(url).toBe(FALLBACK);
  });
});
