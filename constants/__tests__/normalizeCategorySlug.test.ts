import {
  normalizeCategorySlug,
  normalizeCategorySlugs,
  categoryDomainOf,
} from "@/constants/categories";

/**
 * The fixtures are real values observed in podcasts.categories on staging
 * (2026-08-05 probe): canonical slugs, labels stored where slugs belong,
 * case/spacing variants, and off-registry values. The normalizer's contract:
 * rescue everything with a registry home, drop everything without one.
 */
describe("normalizeCategorySlug", () => {
  it("passes canonical slugs through", () => {
    expect(normalizeCategorySlug("politics")).toBe("politics");
    expect(normalizeCategorySlug("crypto-finance")).toBe("crypto-finance");
  });

  it("lowercases case variants of slugs", () => {
    expect(normalizeCategorySlug("Politics")).toBe("politics");
    expect(normalizeCategorySlug("History")).toBe("history");
  });

  it("resolves labels stored where slugs belong", () => {
    expect(normalizeCategorySlug("Artificial Intelligence")).toBe("ai");
    expect(normalizeCategorySlug("Crypto & Blockchain")).toBe("crypto");
    expect(normalizeCategorySlug("Film & Media")).toBe("film");
    expect(normalizeCategorySlug("Mental Health")).toBe("mental-health");
  });

  it("resolves spacing variants to hyphenated slugs", () => {
    expect(normalizeCategorySlug("National Security")).toBe("national-security");
    expect(normalizeCategorySlug("mental health")).toBe("mental-health");
  });

  it("drops off-registry values instead of guessing", () => {
    for (const raw of ["comedy", "true crime", "news", "business", "society", "education", ""]) {
      expect(normalizeCategorySlug(raw)).toBeNull();
    }
    expect(normalizeCategorySlug(null)).toBeNull();
    expect(normalizeCategorySlug(undefined)).toBeNull();
  });
});

describe("normalizeCategorySlugs", () => {
  it("normalizes, dedupes across variants, keeps order, drops junk", () => {
    expect(
      normalizeCategorySlugs(["Politics", "politics", "comedy", "Artificial Intelligence", "ai"]),
    ).toEqual(["politics", "ai"]);
    expect(normalizeCategorySlugs(null)).toEqual([]);
  });
});

describe("categoryDomainOf", () => {
  it("maps slugs to their registry domain", () => {
    expect(categoryDomainOf("politics")).toBe("Politics");
    expect(categoryDomainOf("ai")).toBe("Technology");
    expect(categoryDomainOf("not-a-slug")).toBeNull();
  });
});
