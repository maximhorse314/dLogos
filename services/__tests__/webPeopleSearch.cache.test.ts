import { normalizeQuery } from "@/services/webPeopleSearch/cache";

// The cache's reads and writes are pinned on PGlite (services/__tests__/pglite/webPeopleSearch.pglite.ts).

describe("normalizeQuery", () => {
  it("lowercases, trims, strips a leading @, and collapses whitespace", () => {
    expect(normalizeQuery("  @Sam   Altman  ")).toBe("sam altman");
  });

  it("strips only a single leading @, not internal ones", () => {
    expect(normalizeQuery("@elonmusk")).toBe("elonmusk");
    expect(normalizeQuery("a@b")).toBe("a@b");
  });

  it("collapses runs of internal whitespace to a single space", () => {
    expect(normalizeQuery("John\t\n  Doe")).toBe("john doe");
  });
});
