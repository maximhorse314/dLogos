import type { ResolvedPage } from "@/services/shareCards/types";

/**
 * The generator in the draw route: skip what is not due, draw what is missing, a live
 * card past its refresh, or anything forced; never store a card whose images failed or
 * whose fact is missing; overwrite the one deterministic key with the short cache; draw
 * a composer card at its composer address.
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
const resolveFan = jest.fn(async (..._a: unknown[]) => null);
jest.mock("@/services/shareCards/resolve", () => {
  const actual = jest.requireActual("@/services/shareCards/resolve");
  return { ...actual, resolvePage: (...a: unknown[]) => resolvePage(...a), resolveFan: (...a: unknown[]) => resolveFan(...a) };
});
const item = { kind: "nomination-invitation", data: { guest: { name: "Michael Saylor", imageUrl: null }, podcast: { name: "JRE", imageUrl: null } } };
const drawInputs = jest.fn(async (..._a: unknown[]): Promise<unknown> => ({ item, opts: {} }));
jest.mock("@/services/shareCards/draw/facts", () => ({ drawInputs: (...a: unknown[]) => drawInputs(...a) }));
const renderCardJpeg = jest.fn(async (..._a: unknown[]) => Buffer.from("jpeg"));
jest.mock("@/services/shareCards/draw/render", () => ({
  renderCardJpeg: (...a: unknown[]) => renderCardJpeg(...a),
  createImageLoader: () => () => undefined,
}));

import { drawWith, type DrawDeps } from "@/services/shareCards/draw/generate";

function storageFake(listing: Array<{ name: string }> = []) {
  const upload = jest.fn(async (..._a: unknown[]) => ({ error: null }));
  const list = jest.fn(async (..._a: unknown[]) => ({ data: listing, error: null }));
  const remove = jest.fn(async (..._a: unknown[]) => ({ error: null }));
  return { upload, list, remove, client: { storage: { from: () => ({ upload, list, remove }) } } };
}

let now = Date.UTC(2026, 9, 14, 12, 0, 0);
function deps(storage: ReturnType<typeof storageFake>, state: "exists" | "missing" | "unknown" = "missing", ageMs = 0): DrawDeps {
  return { db: {} as never, storage: storage.client as never, now: () => now, exists: jest.fn(async () => ({ state, modifiedAt: state === "exists" ? now - ageMs : null })) };
}

const request = { ref: PAGE.ref, image: "nomination.invitation" as const };

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "info").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
  now += 10 * 60_000;
});
afterEach(() => jest.restoreAllMocks());

it("draws a missing image and overwrites its one key with the five-minute cache", async () => {
  const storage = storageFake();
  const urls = await drawWith(deps(storage), [{ request }]);
  expect(renderCardJpeg).toHaveBeenCalledTimes(1);
  const [path, , opts] = storage.upload.mock.calls[0] as [string, Buffer, Record<string, unknown>];
  expect(path).toBe("share/nomination/jre/michael-saylor/gi.jpg");
  expect(opts).toMatchObject({ contentType: "image/jpeg", upsert: true, cacheControl: "300" });
  expect(urls).toEqual([`https://sb.test/storage/v1/object/public/seo-images/${path}`]);
});

it("skips an image that exists (or whose existence storage could not say), unless forced", async () => {
  const storage = storageFake();
  await drawWith(deps(storage, "exists"), [{ request }]);
  await drawWith(deps(storage, "unknown"), [{ request }]);
  expect(storage.upload).not.toHaveBeenCalled();
  await drawWith(deps(storage, "exists"), [{ request, force: true }]);
  expect(storage.upload).toHaveBeenCalledTimes(1);
});

it("redraws a live card past its refresh in place, and lists or removes nothing", async () => {
  const storage = storageFake();
  const live = { ref: PAGE.ref, image: "nomination.rally-poster" as const };
  await drawWith(deps(storage, "exists", 60_000), [{ request: live }]);
  expect(storage.upload).not.toHaveBeenCalled();
  await drawWith(deps(storage, "exists", 11 * 60_000), [{ request: live }]);
  expect(storage.upload.mock.calls[0][0]).toBe("share/nomination/jre/michael-saylor/gp.jpg");
  expect(storage.list).not.toHaveBeenCalled();
  expect(storage.remove).not.toHaveBeenCalled();
});

it("stores nothing when an image load failed (the renderer throws) or the card's fact is missing", async () => {
  const storage = storageFake();
  renderCardJpeg.mockRejectedValueOnce(new Error("image load failed"));
  await drawWith(deps(storage), [{ request: { ...request, theme: "dark" } }]);
  drawInputs.mockResolvedValueOnce({ item: { kind: "nomination-voter", data: { ...item.data, voterNumber: null } }, opts: {} });
  await drawWith(deps(storage), [{ request: { ...request, image: "nomination.rally-poster" } }]);
  expect(storage.upload).not.toHaveBeenCalled();
});

it("draws nothing for a page that does not exist, or a fan card without its fan", async () => {
  const storage = storageFake();
  resolvePage.mockResolvedValueOnce(null);
  await drawWith(deps(storage), [{ request: { ...request, image: "nomination.milestone" } }]);
  await drawWith(deps(storage), [{ request: { ...request, image: "nomination.voter", fan: "maya-chen" } }]);
  expect(renderCardJpeg).not.toHaveBeenCalled();
});

it("draws a composer card (a preview entry) at its deterministic composer address", async () => {
  const storage = storageFake();
  await drawWith(deps(storage), [{ request: { ref: PAGE.ref, image: "nomination.voices" }, compose: true, force: true }]);
  expect(storage.upload.mock.calls[0][0]).toBe("share/hub/composer/nomination/jre/michael-saylor/nomination.voices.light.jpg");
  expect(storage.list).not.toHaveBeenCalled();
});
