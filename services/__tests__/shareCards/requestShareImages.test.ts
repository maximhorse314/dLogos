import type { FanRow, ResolvedPage } from "@/services/shareCards/types";

/**
 * Callers get each image's URL at once and, separately, which ones are due a draw (missing, or a
 * live card past its refresh; all, when forced); firing them is the caller's effect. A fan card
 * resolves only for the signed-in fan whose profile slug keys it.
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
const FAN: FanRow = { slug: "maya-chen", email: "jo@x.com", publicName: "Jo K.", imageUrl: null, comment: null, signatureNumber: 7, pledge: { amountCents: 2500, organizationName: null, organizationLogoUrl: null }, boostCents: null };

const resolvePage = jest.fn(async (..._a: unknown[]): Promise<ResolvedPage | null> => PAGE);
const resolveFan = jest.fn(async (..._a: unknown[]): Promise<FanRow | null> => FAN);
const probe = jest.fn(async (..._a: unknown[]): Promise<{ state: string; modifiedAt: number | null }> => ({ state: "missing", modifiedAt: null }));
jest.mock("@/lib/share-templates/probe", () => ({ statShareImage: (...a: unknown[]) => probe(...a) }));
const profileSlug = jest.fn(async (..._a: unknown[]): Promise<string | null> => "maya-chen");
jest.mock("@/services/shareCards/resolve", () => {
  const actual = jest.requireActual("@/services/shareCards/resolve");
  return {
    ...actual,
    resolvePage: (...a: unknown[]) => resolvePage(...a),
    resolveFan: (...a: unknown[]) => resolveFan(...a),
    profileSlugById: (...a: unknown[]) => profileSlug(...a),
  };
});

import { dueDraws, requestShareImages } from "@/services/shareCards";

const db = {} as never;
beforeEach(() => jest.clearAllMocks());

it("returns each image's URL and ?t=, reading each page once", async () => {
  const [a, b] = await requestShareImages(db, {
    requests: [{ ref: PAGE.ref, image: "nomination.default" }, { ref: PAGE.ref, image: "nomination.hype" }],
  });
  expect(a?.url).toMatch(/\/gd\.jpg$/);
  expect(b?.token).toBe("gh");
  expect(resolvePage).toHaveBeenCalledTimes(1);
  expect(probe).not.toHaveBeenCalled();
});

it("says which images are due: missing, or a live card past its refresh", async () => {
  const images = await requestShareImages(db, {
    requests: [{ ref: PAGE.ref, image: "nomination.default" }, { ref: PAGE.ref, image: "nomination.hype" }, { ref: PAGE.ref, image: "nomination.rally" }],
  });
  probe
    .mockResolvedValueOnce({ state: "exists", modifiedAt: Date.now() })
    .mockResolvedValueOnce({ state: "missing", modifiedAt: null })
    .mockResolvedValueOnce({ state: "exists", modifiedAt: Date.now() - 3_600_000 });
  // The hype card is missing; the rally card states the count and is past its ten minutes.
  expect(await dueDraws(images)).toEqual([
    { request: images[1]!.request, force: false },
    { request: images[2]!.request, force: false },
  ]);
});

it("forces every image without probing (the hub's Regenerate)", async () => {
  const images = await requestShareImages(db, { requests: [{ ref: PAGE.ref, image: "nomination.default" }] });
  expect(await dueDraws([...images, null], { force: true })).toEqual([{ request: images[0]!.request, force: true }]);
  expect(probe).not.toHaveBeenCalled();
});

it("resolves a fan card only for the signed-in fan whose profile slug keys it", async () => {
  const req = { ref: PAGE.ref, image: "nomination.pledge-cause" as const, fan: "maya-chen" };
  profileSlug.mockResolvedValueOnce("someone-else");
  expect((await requestShareImages(db, { requests: [req], viewerProfileId: "p-other" }))[0]).toBeNull();
  expect((await requestShareImages(db, { requests: [req], viewerProfileId: null }))[0]).toBeNull();
  expect(resolveFan).not.toHaveBeenCalled();
  profileSlug.mockResolvedValueOnce("Maya-Chen");
  expect((await requestShareImages(db, { requests: [req], viewerProfileId: "p-maya" }))[0]?.token).toBe("fp-maya-chen");
  expect(profileSlug).toHaveBeenLastCalledWith(db, "p-maya");
});

it("answers null for a page that does not exist; a failed read throws to the caller", async () => {
  resolvePage.mockResolvedValueOnce(null);
  expect(await requestShareImages(db, { requests: [{ ref: PAGE.ref, image: "nomination.default" }] })).toEqual([null]);
  resolvePage.mockRejectedValueOnce(new Error("db down"));
  await expect(requestShareImages(db, { requests: [{ ref: PAGE.ref, image: "nomination.default" }] })).rejects.toThrow("db down");
});
