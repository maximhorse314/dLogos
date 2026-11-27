/** @jest-environment node */
// A page's og:image is cached for the entity tier. An answer the chain could not be sure of (a
// failed read, a storage check that could not tell) still serves its fallback, held for seconds.
import { loadOgImage } from "../ogImage";
import { resolveOgImage, resolvePage, type OgResolution } from "@/services/shareCards";
import { fireDraws } from "../draws";

const cacheLife = jest.fn();
jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
const afterQueue: Array<() => unknown> = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => void afterQueue.push(task) }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("../draws", () => ({ fireDraws: jest.fn() }));
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: () => false }));
jest.mock("@/services/shareCards", () => ({
  resolveOgImage: jest.fn(),
  resolvePage: jest.fn(),
  ogFallback: (input: { fallbacks?: string[] }) => ({ url: input.fallbacks?.[0] ?? "/logo_meta.jpg", alt: null, request: null, width: 1200, height: 630 }),
}));

const ref = { page: "nomination", ids: { podcast: "jre", person: "michael-saylor" } } as const;
const image = (url: string) => ({ url, alt: null, request: null, width: 1200, height: 630 });
const answer = (resolution: Partial<OgResolution>) => (resolveOgImage as jest.Mock).mockResolvedValue({ image: image("/gd.jpg"), missing: [], failed: false, ...resolution });

const page = { ref, podcast: null, person: null };

beforeEach(() => {
  jest.clearAllMocks();
  (resolvePage as jest.Mock).mockResolvedValue(page);
  afterQueue.length = 0;
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it("a sure answer keeps the entity tier and hands its missing images to the draw route", async () => {
  const missing = [{ ref, image: "nomination.hype" }] as unknown as OgResolution["missing"];
  answer({ missing });
  await expect(loadOgImage(ref, {})).resolves.toEqual(image("/gd.jpg"));
  // The page read (its own entry, so the page's first wave can start it) and the chain: both the entity tier.
  expect(cacheLife.mock.calls).toEqual([["entity"], ["entity"]]);
  expect(resolveOgImage).toHaveBeenCalledWith({}, { ref, page });
  expect(fireDraws).not.toHaveBeenCalled();
  await afterQueue[0]();
  expect(fireDraws).toHaveBeenCalledWith(missing.map((request) => ({ request })));
});

it("an answer the chain could not be sure of is served and held for seconds", async () => {
  answer({ image: image("https://a/photo.jpg"), failed: true });
  await expect(loadOgImage(ref, { fallbacks: ["https://a/photo.jpg"] })).resolves.toEqual(image("https://a/photo.jpg"));
  expect(cacheLife).toHaveBeenCalledWith("seconds");
});

it("a resolution that throws is held for seconds and answers with the fallback chain", async () => {
  (resolveOgImage as jest.Mock).mockRejectedValue(new Error("boom"));
  await expect(loadOgImage(ref, { fallbacks: ["https://a/photo.jpg"] })).resolves.toEqual(image("https://a/photo.jpg"));
  expect(cacheLife).toHaveBeenCalledWith("seconds");
  expect(afterQueue).toHaveLength(0);
});

it("a failed page read is held for seconds, and the chain reads the page itself", async () => {
  (resolvePage as jest.Mock).mockRejectedValue(new Error("boom"));
  answer({});
  await expect(loadOgImage(ref, {})).resolves.toEqual(image("/gd.jpg"));
  expect(cacheLife).toHaveBeenCalledWith("seconds");
  expect(resolveOgImage).toHaveBeenCalledWith({}, { ref });
});
