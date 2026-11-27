import { canonicalRequest, isDue, locate } from "@/services/shareCards/resolve";
import type { FanRow, ResolvedPage } from "@/services/shareCards/types";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://sb.test";

const page = (over: Partial<ResolvedPage> = {}): ResolvedPage => ({
  ref: { page: "nomination", ids: { podcast: "jre", person: "michael-saylor" } },
  podcast: { id: "p1", slug: "jre", name: "JRE", imageUrl: "https://a/jre.jpg" },
  person: { id: "n1", slug: "michael-saylor", xHandle: "@saylor", firstName: "Michael", lastName: "Saylor", username: null, imageUrl: null },
  overrides: null,
  siteLabel: "dlogos.xyz/d/saylor",
  customTitle: null,
  ctaConfig: null,
  episode: null,
  poll: null,
  ...over,
});
const FAN: FanRow = { slug: "maya-chen", email: "jo@x.com", publicName: "Jo K.", imageUrl: null, comment: "Yes", signatureNumber: 7, pledge: null, boostCents: null };
const NOW = Date.UTC(2026, 9, 14, 12, 0, 0);

describe("isDue", () => {
  const live = { ref: page().ref, image: "nomination.default" as const };
  const never = { ref: page().ref, image: "nomination.invitation" as const };

  it("draws a missing image, and nothing when storage did not answer", () => {
    expect(isDue(never, { state: "missing", modifiedAt: null }, NOW)).toBe(true);
    expect(isDue(live, { state: "unknown", modifiedAt: null }, NOW)).toBe(false);
  });

  it("redraws a live card past its refresh, never one that does not refresh", () => {
    expect(isDue(live, { state: "exists", modifiedAt: NOW - 601_000 }, NOW)).toBe(true);
    expect(isDue(live, { state: "exists", modifiedAt: NOW - 60_000 }, NOW)).toBe(false);
    expect(isDue(never, { state: "exists", modifiedAt: NOW - 365 * 86_400_000 }, NOW)).toBe(false);
  });
});

describe("locate", () => {
  it("addresses an image at one deterministic key under the page's canonical slugs", () => {
    const where = locate(page(), { ref: { page: "nomination", ids: { podcast: "JRE", person: "Michael-Saylor" } }, image: "nomination.hype" }, null)!;
    expect(where.request.ref).toEqual(page().ref);
    expect(where.path).toBe("share/nomination/jre/michael-saylor/gh.jpg");
    expect(where.url).toBe(`https://sb.test/storage/v1/object/public/seo-images/${where.path}`);
    expect(where.token).toBe("gh");
    expect(locate(page({ customTitle: "Get him on" }), { ref: page().ref, image: "nomination.hype" }, null)!.path).toBe(where.path);
  });

  it("gives a page default no link token", () => {
    expect(locate(page(), { ref: page().ref, image: "nomination.default" }, null)!.token).toBeNull();
  });

  it("refuses a preview entry, another page's entry, and a fan card without its fan", () => {
    expect(locate(page(), { ref: page().ref, image: "nomination.voices" }, null)).toBeNull();
    expect(locate(page(), { ref: page().ref, image: "podcast.default" }, null)).toBeNull();
    expect(locate(page(), { ref: page().ref, image: "nomination.voter", fan: "maya-chen" }, null)).toBeNull();
    expect(locate(page(), { ref: page().ref, image: "nomination.voter", fan: "maya-chen" }, FAN)!.token).toBe("fv-maya-chen");
  });

  it("draws a light-only entry light whatever the request says, and keeps a slug's hyphens", () => {
    expect(canonicalRequest(page(), { ref: page().ref, image: "nomination.voter", theme: "dark", fan: "Maya-Chen" })).toEqual({
      ref: page().ref,
      image: "nomination.voter",
      theme: "light",
      fan: "maya-chen",
    });
  });
});
