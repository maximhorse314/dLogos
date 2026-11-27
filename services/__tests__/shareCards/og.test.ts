import type { ResolvedPage } from "@/services/shareCards/types";

/**
 * One og chain for every page: `?t=` → SEO default → hero slot → default, each checked on
 * storage at its one address; then the page's photo, then the site image. Missing images, and live
 * cards past their refresh (served meanwhile), are reported for the draw route (never a fan's).
 */
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://sb.test";

const PAGE: ResolvedPage = {
  ref: { page: "nomination", ids: { podcast: "jre", person: "michael-saylor" } },
  podcast: { id: "p1", slug: "jre", name: "JRE", imageUrl: null },
  person: { id: "n1", slug: "michael-saylor", xHandle: null, firstName: "Michael", lastName: "Saylor", username: null, imageUrl: null },
  overrides: null,
  siteLabel: null,
  customTitle: null,
  ctaConfig: null,
  episode: null,
  poll: null,
};
const resolvePage = jest.fn(async (..._a: unknown[]): Promise<ResolvedPage | null> => PAGE);
const resolveFan = jest.fn(async (..._a: unknown[]): Promise<unknown> => null);
jest.mock("@/services/shareCards/resolve", () => {
  const actual = jest.requireActual("@/services/shareCards/resolve");
  return { ...actual, resolvePage: (...a: unknown[]) => resolvePage(...a), resolveFan: (...a: unknown[]) => resolveFan(...a) };
});
const existing = new Map<string, number>();
const unknown = new Set<string>();
jest.mock("@/lib/share-templates/probe", () => ({
  statShareImage: async (url: string) =>
    unknown.has(url.replace(/\.jpg$/, ""))
      ? { state: "unknown", modifiedAt: null }
      : existing.has(url.replace(/\.jpg$/, ""))
        ? { state: "exists", modifiedAt: existing.get(url.replace(/\.jpg$/, "")) }
        : { state: "missing", modifiedAt: null },
}));
const fresh = (key: string, ageMs = 0) => existing.set(key, Date.now() - ageMs);

import { resolveOgImage } from "@/services/shareCards/og";

const FOLDER = "https://sb.test/storage/v1/object/public/seo-images/share/nomination/jre/michael-saylor";
const ref = PAGE.ref;
const db = {} as never;

beforeEach(() => {
  existing.clear();
  unknown.clear();
  jest.clearAllMocks();
});

it("takes ?t= when its image exists, with the entry's alt text", async () => {
  fresh(`${FOLDER}/gh`);
  const { image, missing } = await resolveOgImage(db, { ref, t: "gh", fallbacks: ["https://a/photo.jpg"] });
  expect(image.url).toBe(`${FOLDER}/gh.jpg`);
  expect(image.alt).toBe("Vote card (hype): Michael Saylor on JRE, on dLogos");
  expect([image.width, image.height]).toEqual([1200, 630]);
  expect(missing).toEqual([]);
});

it("says when its answer may stand in for a better one: a failed read, or a storage check that could not tell", async () => {
  fresh(`${FOLDER}/gd`);
  expect((await resolveOgImage(db, { ref, t: "gh" })).failed).toBe(false);
  unknown.add(`${FOLDER}/gh`);
  expect(await resolveOgImage(db, { ref, t: "gh" })).toMatchObject({ failed: true, image: { url: `${FOLDER}/gd.jpg` } });
  jest.spyOn(console, "warn").mockImplementationOnce(() => {});
  resolvePage.mockRejectedValueOnce(new Error("57014 statement timeout"));
  expect(await resolveOgImage(db, { ref, fallbacks: ["https://a/photo.jpg"] })).toMatchObject({ failed: true, image: { url: "https://a/photo.jpg" } });
});

it("falls through a missing image to the next step, and reports it for the draw route", async () => {
  fresh(`${FOLDER}/gd`);
  const { image, missing } = await resolveOgImage(db, { ref, t: "gh" });
  expect(image.url).toBe(`${FOLDER}/gd.jpg`);
  expect(missing.map((r) => r.image)).toEqual(["nomination.hype"]);
});

it("serves a live card past its refresh as it is, and reports it for a redraw at the same address", async () => {
  fresh(`${FOLDER}/gd`, 11 * 60_000);
  const { image, missing } = await resolveOgImage(db, { ref });
  expect(image.url).toBe(`${FOLDER}/gd.jpg`);
  expect(missing.map((r) => r.image)).toEqual(["nomination.default"]);
});

it("serves the SEO default, then a custom slot, then the hero slot", async () => {
  fresh(`${FOLDER}/gc`);
  expect((await resolveOgImage(db, { ref, seoDefault: "gc" })).image.url).toBe(`${FOLDER}/gc.jpg`);
  expect((await resolveOgImage(db, { ref, seoDefault: "c2", customUrls: { 2: "https://cdn/c2.jpg" } })).image.url).toBe("https://cdn/c2.jpg");
  expect((await resolveOgImage(db, { ref, heroSlot: 3, customUrls: { 3: "https://cdn/c3.jpg" } })).image.url).toBe("https://cdn/c3.jpg");
});

it("ends at the page's photo, then the site image, when nothing is drawn", async () => {
  expect((await resolveOgImage(db, { ref, fallbacks: [null, "https://a/photo.jpg"] })).image).toMatchObject({ url: "https://a/photo.jpg", request: null });
  expect((await resolveOgImage(db, { ref })).image.url).toBe("/logo_meta.jpg");
  resolvePage.mockResolvedValueOnce(null);
  expect((await resolveOgImage(db, { ref, fallbacks: ["https://a/p.jpg"] })).image.url).toBe("https://a/p.jpg");
});

it("unwraps a stored /api/v2/image-proxy?url= photo or custom slot to its source", async () => {
  const proxied = (u: string) => `/api/v2/image-proxy?url=${encodeURIComponent(u)}`;
  expect((await resolveOgImage(db, { ref, fallbacks: [proxied("https://a/photo.jpg")] })).image.url).toBe("https://a/photo.jpg");
  expect((await resolveOgImage(db, { ref, fallbacks: ["/api/v2/image-proxy?w=1", "https://a/p.jpg"] })).image.url).toBe("https://a/p.jpg");
  expect((await resolveOgImage(db, { ref, heroSlot: 3, customUrls: { 3: proxied("https://cdn/c3.jpg") } })).image.url).toBe("https://cdn/c3.jpg");
});

it("serves a fan's card only when it exists, and never asks for it to be drawn", async () => {
  resolveFan.mockResolvedValue({ slug: "maya-chen", email: "jo@x.com", publicName: "Jo K.", imageUrl: null, comment: null, signatureNumber: 7, pledge: null, boostCents: null });
  const { missing } = await resolveOgImage(db, { ref, t: "fp-maya-chen" });
  expect(missing.map((r) => r.image)).toEqual(["nomination.default"]);
});
