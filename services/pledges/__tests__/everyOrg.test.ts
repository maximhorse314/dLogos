import {
  fetchNonprofitBySlugOrEin,
  mapNonprofitToVerifiedOrgInsert,
  normalizeOrganizationWebsiteUrl,
} from "@/services/pledges/everyOrg";

/**
 * THE DASHED-EIN RETRY, which is the whole reason the seeded organizations had no logo.
 *
 * every.org exposes no EIN endpoint — `fetchNonprofitBySlugOrEin` runs its free-text search,
 * and that index holds EINs as nine bare digits. Verified against the live API: "62-0646012"
 * returns nothing and "620646012" returns St. Jude with its Cloudinary logo. Organizations
 * imported from every.org store the digits-only form and re-synced fine; the hand-seeded ones
 * carry the EIN as a human writes it, so every re-sync failed with "No nonprofit found" and
 * their `image_url` was never filled — which is what put initials on the beneficiary card.
 */

const hit = (name: string, ein: string) => ({
  name,
  ein,
  description: "d",
  logoUrl: "https://img.example/logo.png",
  profileUrl: `https://www.every.org/${name.toLowerCase().replace(/\W+/g, "-")}`,
  websiteUrl: null,
});

describe("fetchNonprofitBySlugOrEin", () => {
  const realFetch = global.fetch;
  let calls: string[] = [];

  function mockSearch(byTerm: Record<string, unknown[]>) {
    calls = [];
    global.fetch = jest.fn(async (url: unknown) => {
      const term = decodeURIComponent(String(url).split("/search/")[1].split("?")[0]);
      calls.push(term);
      return {
        ok: true,
        json: async () => ({ nonprofits: byTerm[term] ?? [] }),
      };
    }) as unknown as typeof fetch;
  }

  beforeAll(() => {
    process.env.EVERY_ORG_API_KEY = "test-key";
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  it("retries a dashed EIN as bare digits and finds the nonprofit", async () => {
    mockSearch({ "620646012": [hit("St. Jude Children's Research Hospital", "620646012")] });

    const found = await fetchNonprofitBySlugOrEin("62-0646012");

    expect(found?.name).toContain("St. Jude");
    /* The logo is the point: without the retry the card falls back to initials. */
    expect(found?.logoUrl).toBe("https://img.example/logo.png");
    expect(calls).toEqual(["62-0646012", "620646012"]);
  });

  /* One request when the first one answers. The retry is a fallback, not a second lookup. */
  it("does not retry when the first search already matched", async () => {
    mockSearch({ "620646012": [hit("St. Jude Children's Research Hospital", "620646012")] });

    await fetchNonprofitBySlugOrEin("620646012");

    expect(calls).toEqual(["620646012"]);
  });

  /* A slug is not an EIN, so a miss on one must not spend a second request on digits. */
  it("does not retry a slug that has no nine digits in it", async () => {
    mockSearch({});

    expect(await fetchNonprofitBySlugOrEin("against-malaria")).toBeNull();
    expect(calls).toEqual(["against-malaria"]);
  });

  it("still answers null when neither form is found", async () => {
    mockSearch({});

    expect(await fetchNonprofitBySlugOrEin("99-9999999")).toBeNull();
    expect(calls).toEqual(["99-9999999", "999999999"]);
  });

  /* The exact-match preference still applies to whichever search actually answered. */
  it("prefers the EIN-exact hit over a fuzzy one from the retry", async () => {
    mockSearch({
      "203069841": [
        hit("Against Malaria Trust Fund", "111111111"),
        hit("The Against Malaria Foundation", "203069841"),
      ],
    });

    const found = await fetchNonprofitBySlugOrEin("20-3069841");
    expect(found?.ein).toBe("203069841");
  });
});

/**
 * A BARE HOST IN AN href IS A RELATIVE PATH.
 *
 * The stored `website_url` is rendered straight into a link on the admin pane, so an
 * un-schemed value navigates inside dLogos instead of to the charity. every.org
 * returns both shapes — `http://www.aclu.org` for one org, `humanetech.com` for the
 * next — so the normalizer is per-record rather than an assumption a caller can make.
 */
describe("normalizeOrganizationWebsiteUrl", () => {
  it("leaves a schemed url exactly as it came", () => {
    expect(normalizeOrganizationWebsiteUrl("http://www.aclu.org")).toBe("http://www.aclu.org");
    expect(normalizeOrganizationWebsiteUrl("https://www.stjude.org")).toBe("https://www.stjude.org");
    expect(normalizeOrganizationWebsiteUrl("HTTPS://Example.org")).toBe("HTTPS://Example.org");
  });

  it("adds https to a bare host", () => {
    expect(normalizeOrganizationWebsiteUrl("humanetech.com")).toBe("https://humanetech.com");
    expect(normalizeOrganizationWebsiteUrl(" humanetech.com ")).toBe("https://humanetech.com");
  });

  it("reports an absent website as null rather than as an empty link", () => {
    expect(normalizeOrganizationWebsiteUrl(null)).toBeNull();
    expect(normalizeOrganizationWebsiteUrl(undefined)).toBeNull();
    expect(normalizeOrganizationWebsiteUrl("  ")).toBeNull();
  });

  it("keeps the every.org profile as the fallback when there is no website at all", () => {
    const mapped = mapNonprofitToVerifiedOrgInsert({
      name: "Center For Humane Technology",
      ein: "823492182",
      description: "",
      logoUrl: null,
      profileUrl: "https://www.every.org/center-for-humane-technology",
      websiteUrl: null,
    });

    expect(mapped.website_url).toBe("https://www.every.org/center-for-humane-technology");
  });

  it("schemes the website when there IS one, rather than falling back", () => {
    const mapped = mapNonprofitToVerifiedOrgInsert({
      name: "Center For Humane Technology",
      ein: "823492182",
      description: "",
      logoUrl: null,
      profileUrl: "https://www.every.org/center-for-humane-technology",
      websiteUrl: "humanetech.com",
    });

    expect(mapped.website_url).toBe("https://humanetech.com");
  });
});
