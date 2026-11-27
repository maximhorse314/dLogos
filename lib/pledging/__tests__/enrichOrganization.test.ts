import { buildOrganizationEnrichment, organizationEveryOrgSlug } from "@/lib/pledging/enrichOrganization";
import { enrichVerifiedOrganization } from "@/services/pledges/organizations";
import type { Db } from "@/db/client";
import { upsizeEveryOrgLogoUrl } from "@/lib/pledging/organizationLogo";
import type { EveryOrgNonprofitDetails } from "@/services/pledges/everyOrg";

/**
 * WHAT THESE TESTS DEFEND.
 *
 * Enrichment writes to rows a human may have curated and runs on the path of an admin action,
 * so the two properties worth pinning are not "does it copy fields" but "can it ever overwrite"
 * and "can it ever fail the caller". Both are invariants rather than behaviours, and both are
 * silent when broken — a clobbered mission looks like an edit nobody made, and a thrown
 * enrichment looks like a broken import.
 *
 * The live figures behind the upsizing case were measured against every.org on 2026-08-17: the
 * search and details endpoints both build `logoUrl` at `c_lfill,w_24,h_24,dpr_2`, and raising
 * that segment to w_192 returns 200 from Cloudinary (8,214 bytes against 1,188).
 */

const details = (over: Partial<EveryOrgNonprofitDetails> = {}): EveryOrgNonprofitDetails => ({
  name: "The Against Malaria Foundation",
  ein: "203069841",
  description: "AMF funds long-lasting insecticide-treated net distributions.",
  logoUrl:
    "https://res.cloudinary.com/everydotorg/image/upload/c_lfill,w_24,h_24,dpr_2/c_crop,ar_24:24/q_auto,f_auto,fl_progressive/profile_pics/abc123",
  coverImageUrl:
    "https://res.cloudinary.com/everydotorg/image/upload/f_auto,c_limit,w_3840,q_80/profile_pics/cover9",
  websiteUrl: "againstmalaria.com",
  profileUrl: "https://www.every.org/givewell-amf",
  slug: "givewell-amf",
  ...over,
});

describe("buildOrganizationEnrichment — fills empty, never clobbers", () => {
  it("fills every field on a row that has none of them", () => {
    const patch = buildOrganizationEnrichment(
      { image_url: null, display_description: "", website_url: null, backdrop_image_url: null },
      details()
    );

    expect(patch.display_description).toBe(
      "AMF funds long-lasting insecticide-treated net distributions."
    );
    expect(patch.website_url).toBe("https://againstmalaria.com");
    expect(patch.image_url).toContain("w_192,h_192");
    expect(patch.backdrop_image_url).toContain("profile_pics/cover9");
  });

  /**
   * THE BACKDROP (founder's ruling, 2026-08-19). This field was curated-only, so the three cases
   * pinned here are the ones the reversal turns on: it fills when empty, it is untouchable when
   * an admin set one, and an every.org profile with no cover writes NOTHING rather than a
   * placeholder or an empty string.
   */
  it("fills an empty backdrop from every.org's cover image", () => {
    const patch = buildOrganizationEnrichment({ backdrop_image_url: null }, details());

    expect(patch.backdrop_image_url).toBe(
      "https://res.cloudinary.com/everydotorg/image/upload/f_auto,c_limit,w_3840,q_80/profile_pics/cover9"
    );
    // VERBATIM: not routed through the logo sizer, which would invite a later "fix" that caps a
    // 3840px banner at the logo's 192px target.
    expect(patch.backdrop_image_url).not.toContain("w_192");
  });

  it("leaves an admin's backdrop alone, whatever every.org holds", () => {
    const patch = buildOrganizationEnrichment(
      { backdrop_image_url: "https://cdn.dlogos.xyz/hand-picked-backdrop.jpg" },
      details()
    );

    expect(patch).not.toHaveProperty("backdrop_image_url");
  });

  it("writes no backdrop at all when every.org has no cover image", () => {
    const patch = buildOrganizationEnrichment(
      { backdrop_image_url: null },
      details({ coverImageUrl: null })
    );

    expect(patch).not.toHaveProperty("backdrop_image_url");
  });

  it("NEVER overwrites a curated value, even when every.org has a different one", () => {
    const curated = {
      image_url: "https://cdn.dlogos.xyz/hand-picked-logo.png",
      display_description: "A mission an admin wrote by hand.",
      website_url: "https://curated.example",
      backdrop_image_url: "https://cdn.dlogos.xyz/hand-picked-backdrop.jpg",
    };

    const patch = buildOrganizationEnrichment(curated, details());

    /* An empty patch is the point: there is no field for a bad merge to reach. */
    expect(patch).toEqual({});
  });

  it("treats whitespace as empty, since both text columns are NOT NULL and default to ''", () => {
    const patch = buildOrganizationEnrichment(
      { image_url: "  ", display_description: "   ", website_url: "\t", backdrop_image_url: " " },
      details()
    );

    expect(Object.keys(patch).sort()).toEqual([
      "backdrop_image_url",
      "display_description",
      "image_url",
      "website_url",
    ]);
  });

  it("fills only the empty field and leaves the populated ones out of the patch", () => {
    const patch = buildOrganizationEnrichment(
      {
        image_url: null,
        display_description: "Curated mission.",
        website_url: "https://curated.example",
        backdrop_image_url: "https://cdn.dlogos.xyz/backdrop.jpg",
      },
      details()
    );

    expect(Object.keys(patch)).toEqual(["image_url"]);
  });

  it("falls back to the cover image when every.org has no logo, and to nothing when it has neither", () => {
    const withCover = buildOrganizationEnrichment({ image_url: null }, details({ logoUrl: null }));
    expect(withCover.image_url).toContain("profile_pics/cover9");

    /* CHT's real shape: unclaimed profile, both Cloudinary ids null. Initials stand. */
    const withNeither = buildOrganizationEnrichment(
      { image_url: null },
      details({ logoUrl: null, coverImageUrl: null })
    );
    expect(withNeither.image_url).toBeUndefined();
  });

  it("falls back to the every.org profile URL when the nonprofit lists no website", () => {
    const patch = buildOrganizationEnrichment({ website_url: "" }, details({ websiteUrl: null }));
    expect(patch.website_url).toBe("https://www.every.org/givewell-amf");
  });
});

describe("upsizeEveryOrgLogoUrl", () => {
  it("raises every.org's 24px thumbnail to the size the card draws", () => {
    expect(upsizeEveryOrgLogoUrl(details().logoUrl)).toBe(
      "https://res.cloudinary.com/everydotorg/image/upload/c_lfill,w_192,h_192,dpr_2/c_crop,ar_24:24/q_auto,f_auto,fl_progressive/profile_pics/abc123"
    );
  });

  it("leaves a URL that is already large enough alone", () => {
    const big = details().logoUrl!.replace("w_24,h_24", "w_400,h_400");
    expect(upsizeEveryOrgLogoUrl(big)).toBe(big);
  });

  it("returns a non-every.org URL VERBATIM — rewriting an unknown path is how a logo 404s", () => {
    const foreign = "https://cdn.example.com/upload/c_lfill,w_24,h_24/logo.png";
    expect(upsizeEveryOrgLogoUrl(foreign)).toBe(foreign);
  });

  it("is null for an absent logo, so the caller renders initials rather than podcast artwork", () => {
    expect(upsizeEveryOrgLogoUrl(null)).toBeNull();
    expect(upsizeEveryOrgLogoUrl("   ")).toBeNull();
  });
});

describe("organizationEveryOrgSlug", () => {
  it("prefers the column and falls back to the stored profile URL", () => {
    expect(organizationEveryOrgSlug({ every_org_slug: "nami" })).toBe("nami");
    expect(
      organizationEveryOrgSlug({ every_org_profile_url: "https://www.every.org/eji" })
    ).toBe("eji");
    expect(organizationEveryOrgSlug({})).toBeNull();
  });
});

describe("enrichVerifiedOrganization — best effort, never throws", () => {
  const realFetch = global.fetch;
  let updated: Record<string, unknown> | null;

  /** A Drizzle handle that records the one `update(...).set(...)` the enrichment makes. */
  const client = () => {
    updated = null;
    return {
      update: () => ({
        set: (values: Record<string, unknown>) => {
          updated = values;
          return { where: async () => undefined };
        },
      }),
    } as unknown as Db;
  };

  beforeAll(() => {
    process.env.EVERY_ORG_API_KEY = "test-key";
  });
  afterEach(() => {
    global.fetch = realFetch;
    jest.restoreAllMocks();
  });

  const row = {
    id: "org-1",
    name: "Test Org",
    image_url: null,
    display_description: "",
    website_url: "",
    every_org_slug: "test-org",
  };

  it("writes the patch and reports it when every.org answers", async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          nonprofit: {
            name: "Test Org",
            descriptionLong: "The long profile copy.",
            logoUrl: details().logoUrl,
            websiteUrl: "testorg.org",
            primarySlug: "test-org",
          },
        },
      }),
    })) as unknown as typeof fetch;

    const result = await enrichVerifiedOrganization(client(), row);

    expect(result.outcome).toBe("filled");
    expect(result.patch.display_description).toBe("The long profile copy.");
    expect(updated).toMatchObject({ websiteUrl: "https://testorg.org" });
  });

  it("survives an every.org outage without throwing, and writes nothing", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    global.fetch = jest.fn(async () => {
      throw new Error("ECONNRESET");
    }) as unknown as typeof fetch;

    await expect(enrichVerifiedOrganization(client(), row)).resolves.toMatchObject({
      outcome: "lookup-failed",
      patch: {},
    });
    expect(updated).toBeNull();
  });

  it("survives a 500 from every.org", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      text: async () => "boom",
    })) as unknown as typeof fetch;

    const result = await enrichVerifiedOrganization(client(), row);
    expect(result.outcome).toBe("lookup-failed");
  });

  it("reports a slug every.org does not know as data, not as failure", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 404,
      json: async () => ({ message: "does not exist" }),
      text: async () => "does not exist",
    })) as unknown as typeof fetch;

    const result = await enrichVerifiedOrganization(client(), row);
    expect(result.outcome).toBe("not-on-every-org");
    expect(updated).toBeNull();
  });

  it("makes NO network call when every fillable field already holds a value", async () => {
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const result = await enrichVerifiedOrganization(client(), {
      id: "org-2",
      image_url: "https://img.example/logo.png",
      display_description: "Mission.",
      website_url: "https://example.org",
      backdrop_image_url: "https://img.example/backdrop.jpg",
      every_org_slug: "whatever",
    });

    expect(result.outcome).toBe("already-complete");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  /**
   * THE SHORT-CIRCUIT MUST NAME EVERY FILLABLE COLUMN, and this is the test that says so. A
   * field added to the patch but not to that gate is unreachable on any row that is otherwise
   * complete, and "already-complete" is a SUCCESS outcome, so the omission never surfaces as
   * an error. `backdrop_image_url` was exactly that shape on 2026-08-19.
   */
  it("still looks when only the backdrop is missing", async () => {
    const fetchSpy = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: { nonprofit: { name: "X", coverImageUrl: "https://img.example/cover.jpg" } },
      }),
    }));
    global.fetch = fetchSpy as unknown as typeof fetch;

    const result = await enrichVerifiedOrganization(client(), {
      id: "org-4",
      image_url: "https://img.example/logo.png",
      display_description: "Mission.",
      website_url: "https://example.org",
      backdrop_image_url: null,
      every_org_slug: "whatever",
    });

    expect(fetchSpy).toHaveBeenCalled();
    expect(result.patch.backdrop_image_url).toBe("https://img.example/cover.jpg");
  });

  it("makes no network call for a row with no every.org identity at all", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const result = await enrichVerifiedOrganization(client(), { id: "org-3", image_url: null });

    expect(result.outcome).toBe("no-slug");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  /**
   * `display_name`, `long_description` and `social_links` exist because an ADMIN wrote them in
   * the organization editor. every.org has no opinion to contribute about any of them, so they
   * are not merely spared when filled — they are never in the patch at all, on a blank row or a
   * curated one. `backdrop_image_url` used to be in this group and left it on 2026-08-19; it is
   * asserted PRESENT below, which is what stops the reversal being undone by accident. Pinned here because the patch is computed by hand and the next person adding a
   * field to `EnrichableOrganization` will read this file before the docblock.
   */
  it("never writes the curated-only columns, even on a row where they are blank", () => {
    // Not an inline literal: the extra keys are the point, and an excess-property check would
    // reject the very shape this test exists to feed it.
    const curatedRow = {
      image_url: null,
      display_description: null,
      website_url: null,
      backdrop_image_url: null,
      display_name: null,
      long_description: null,
      social_links: [],
    };

    const patch = buildOrganizationEnrichment(
      curatedRow,
      details({ description: "Copy.", websiteUrl: "https://example.org" })
    );

    expect(Object.keys(patch).sort()).toEqual([
      "backdrop_image_url",
      "display_description",
      "image_url",
      "website_url",
    ]);
    expect(patch).not.toHaveProperty("display_name");
    expect(patch).not.toHaveProperty("long_description");
    expect(patch).not.toHaveProperty("social_links");
  });

  it("does not fail the caller when the database write is refused", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: { nonprofit: { name: "X", descriptionLong: "Copy." } } }),
    })) as unknown as typeof fetch;

    const failing = {
      update: () => ({
        set: () => ({
          where: async () => {
            throw new Error("permission denied for table verified_organizations");
          },
        }),
      }),
    } as unknown as Db;

    await expect(enrichVerifiedOrganization(failing, row)).resolves.toMatchObject({
      outcome: "write-failed",
    });
  });
});
