import { SITE_URL } from "@/lib/seo";
import { nominationJsonLd, nominationMetadata } from "../metadata";
import type { NominationCore } from "../types";

const IMAGE = "https://sb.test/storage/v1/object/public/seo-images/share/nomination/jre/michael-saylor/gd.v1.abc123.jpg";
const resolveOgImage = jest.fn(async (..._a: unknown[]) => ({ url: IMAGE, alt: "Vote card: Michael Saylor on JRE, on dLogos", width: 1200, height: 630, request: null }));
jest.mock("@/app/_shared/share/ogImage", () => ({ loadOgImage: (...a: unknown[]) => resolveOgImage(...a) }));

function core(overrides: Partial<NominationCore> = {}): NominationCore {
  const nominee = { id: "n1", slug: "michael-saylor", first_name: "Michael", last_name: "Saylor", x_handle: "@saylor", image_url: null };
  return {
    podcast: { id: "p1", slug: "jre", name: "JRE", description: null, image_url: "/api/image-proxy?url=x", updated_at: "2026-09-01T00:00:00.000Z" },
    nomination: { first_vote_at: "2026-08-01T00:00:00.000Z", nominee },
    nominee,
    resolvedNominee: { id: "n1", slug: "michael-saylor", x_handle: "@saylor" },
    nomineeCacheKey: "michael-saylor",
    pageConfig: null,
    metadataRow: null,
    signatureCount: 42,
    sharesCount: 0,
    pageViewsCount: 0,
    shareTemplates: [],
    sponsors: [],
    hostProfiles: [],
    pledgeEnabled: false,
    pledgeStats: null,
    ids: { podcastId: "p1", nomineeProfileId: "n1" },
    visibility: {},
    moneyFlagGates: { boosted: true, pledged: false },
    ...overrides,
  };
}

const sections = {
  topics: [{ id: "t1", title: "Bitcoin", updated_at: "2026-09-20T00:00:00.000Z" }],
  questions: [{ id: "q1", title: "Why now?", updated_at: null }],
  totalSignatures: 43,
};

describe("nominationMetadata", () => {
  const canonical = `${SITE_URL}/podcasts/jre/guests/michael-saylor`;

  it("emits the Pages route's head", async () => {
    const m = await nominationMetadata({ core: core(), sections, t: undefined });
    expect(m.title).toBe("Get Michael Saylor on JRE | dLogos");
    expect(m.alternates).toEqual({ canonical });
    expect(m.robots).toEqual({ index: true, follow: true, "max-image-preview": "large" });
    expect(m.keywords).toContain("@saylor, Bitcoin, Why now?");
    expect(m.openGraph).toMatchObject({
      siteName: "dLogos",
      type: "article",
      url: canonical,
      section: "Podcast Guest Voting",
      modifiedTime: "2026-09-20T00:00:00.000Z",
      tags: ["Bitcoin", "Why now?"],
    });
    expect((m.openGraph as { images: unknown[] }).images).toEqual([
      { url: IMAGE, secureUrl: IMAGE, width: 1200, height: 630, alt: "Vote card: Michael Saylor on JRE, on dLogos", type: "image/jpeg" },
    ]);
    expect(m.twitter).toMatchObject({ card: "summary_large_image", creator: "@saylor", images: [IMAGE] });
    expect(m.appLinks).toEqual({ ios: { url: canonical }, android: { package: "", url: canonical }, web: { url: canonical } });
  });

  it("hands ?t=, the SEO default, the hero slot and the fallbacks to the one og chain", async () => {
    const rows = [{ slot: 2, hero_order: 1, image_url: "https://sb.test/c2.jpg" }];
    await nominationMetadata({ core: core({ pageConfig: { share_overrides: { seoDefaultVariant: "gh" } }, shareTemplates: rows }), sections, t: "fp-ab12cd" });
    const [ref, input] = resolveOgImage.mock.calls.at(-1) as [unknown, { t: string; seoDefault: string; heroSlot: number; customUrls: Record<number, string>; fallbacks: string[] }];
    expect(ref).toEqual({ page: "nomination", ids: { podcast: "jre", person: "michael-saylor" } });
    expect(input).toMatchObject({ t: "fp-ab12cd", seoDefault: "gh", heroSlot: 2 });
    expect(input.customUrls[2]).toBe("https://sb.test/c2.jpg");
    expect(input.fallbacks.at(-1)).toBe(`${SITE_URL}/logo_meta.jpg`);
  });

  it("a repeated ?t= counts as absent", async () => {
    await nominationMetadata({ core: core(), sections, t: ["gh", "gc"] });
    expect((resolveOgImage.mock.calls.at(-1) as [unknown, { t: string | null }])[1].t).toBeNull();
  });

  it("a hidden page (only ever rendered for an admin) is noindex", async () => {
    const m = await nominationMetadata({ core: core({ pageConfig: { hidden: true } }), sections, t: undefined });
    expect(m.robots).toEqual({ index: false, follow: false });
  });

  it("a failed sections read drops the topics, not the head", async () => {
    const m = await nominationMetadata({ core: core(), sections: null, t: undefined });
    expect((m.openGraph as { tags: string[] }).tags).toEqual([]);
    expect(m.description).toContain("Join 42 supporters");
  });
});

describe("nominationJsonLd", () => {
  it("counts the sections' total, else core's", async () => {
    const vote = (g: object) => (g as { "@graph": Array<{ "@type": string; result?: { userInteractionCount: number } }> })["@graph"].find((n) => n["@type"] === "VoteAction")?.result?.userInteractionCount;
    expect(vote(await nominationJsonLd({ core: core(), sections, t: undefined }))).toBe(43);
    expect(vote(await nominationJsonLd({ core: core(), sections: null, t: undefined }))).toBe(42);
  });
});
