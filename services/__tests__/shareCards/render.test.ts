import fs from "node:fs";
import path from "node:path";
import {
  nodeLoadImage,
  loadImageResult,
  createImageLoader,
  renderCardJpeg,
  type ImageResult,
} from "@/services/shareCards/draw/render";
import { serverAppBase } from "@/lib/share-templates/shared/serverFetch";
import type { CandidateData } from "@/lib/share-templates/shared/types";

const APP_BASE = serverAppBase();

/**
 * How the server renderer fetches a card's images. Each rule is a way a
 * server-drawn card would silently differ from the browser's:
 *  - the image proxy is unwrapped (Node has no canvas taint to avoid);
 *  - a public SVG with a PNG twin draws the PNG (Skia drops the raster the
 *    wordmark SVG wraps, so the gold mark would vanish);
 *  - anything else is fetched from its absolute URL with a browser user agent,
 *    a timeout and redirects followed, and a format Skia cannot decode safely is
 *    converted first.
 *
 * Runs under the repo's jsdom environment (jest.setup.js needs `window`), so
 * responses are plain objects with the members loadImageResult reads.
 */
const FIXTURES = path.join(__dirname, "fixtures");
const PNG = fs.readFileSync(path.join(process.cwd(), "public/dLogos_full_text_black.png"));
const body = (bytes: Buffer) => ({ ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
const ok = () => body(PNG);
const realFetch = global.fetch;
let fetchMock: jest.Mock;

beforeEach(() => {
  fetchMock = jest.fn(async () => ok());
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

it("unwraps the image proxy and fetches the real host with a browser UA, following redirects", async () => {
  const img = await nodeLoadImage(`/api/v2/image-proxy?url=${encodeURIComponent("https://example.com/a.png")}`);
  expect(img).not.toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [target, init] = fetchMock.mock.calls[0];
  expect(target).toBe("https://example.com/a.png");
  expect((init as RequestInit).headers).toMatchObject({ "User-Agent": expect.stringContaining("Mozilla/5.0") });
  expect((init as RequestInit).redirect).toBe("follow");
});

it("draws the wordmark's PNG twin from public/, without the network", async () => {
  const img = await nodeLoadImage("/dLogos_full_text_black.svg");
  expect(fetchMock).not.toHaveBeenCalled();
  // The PNG is 360x108; the SVG it replaces is 1661x497.
  expect([img?.width, img?.height]).toEqual([360, 108]);
});

it("fetches a same-origin path it cannot find in public/ from the app's absolute URL", async () => {
  await nodeLoadImage("/api/v2/something.png");
  expect(fetchMock.mock.calls[0][0]).toBe(`${APP_BASE}/api/v2/something.png`);
});

it("never reads outside public/", async () => {
  await nodeLoadImage("/../package.json");
  expect(fetchMock.mock.calls[0][0]).toBe(`${APP_BASE}/../package.json`);
});

it("answers null for a failed fetch instead of throwing", async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) });
  await expect(nodeLoadImage("https://example.com/missing.png")).resolves.toBeNull();
  fetchMock.mockRejectedValueOnce(new Error("offline"));
  await expect(nodeLoadImage("https://example.com/down.png")).resolves.toBeNull();
});

/**
 * Every format a stored photo URL serves draws. WebP and GIF decode natively;
 * AVIF, SVG and TIFF go through sharp first (TIFF bytes handed to the canvas
 * addon crash the process).
 */
describe("formats", () => {
  it.each([
    ["face.jpg", 160, 160],
    ["show.png", 160, 160],
    ["fan.webp", 96, 96],
    ["art.avif", 160, 160],
    ["thumb.tiff", 192, 108],
    ["logo.svg", 120, 120],
  ])("draws %s", async (file, width, height) => {
    fetchMock.mockResolvedValueOnce(body(fs.readFileSync(path.join(FIXTURES, file))));
    const result = await loadImageResult(`https://example.com/${file}`);
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") expect([result.img.width, result.img.height]).toEqual([width, height]);
  });

  it("calls bytes that are not an image gone, not a photo", async () => {
    fetchMock.mockResolvedValueOnce(body(Buffer.from("<!doctype html><title>Sign in</title>")));
    await expect(loadImageResult("https://example.com/a.png")).resolves.toEqual({ kind: "gone", reason: "not an image" });
  });
});

/**
 * A transient miss (429, 5xx, timeout, offline) is retried by the loader; an
 * image that is really gone is not. Either one stops the card (renderCardJpeg).
 */
describe("loadImageResult", () => {
  it.each([400, 403, 404, 410])("calls a %i gone", async (status) => {
    fetchMock.mockResolvedValueOnce({ ok: false, status, arrayBuffer: async () => new ArrayBuffer(0) });
    await expect(loadImageResult("https://example.com/a.png")).resolves.toEqual({ kind: "gone", reason: `HTTP ${status}` });
  });

  it("calls a 429, a 5xx or a network error a failure", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 429, arrayBuffer: async () => new ArrayBuffer(0) });
    await expect(loadImageResult("https://example.com/a.png")).resolves.toMatchObject({ kind: "failed" });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503, arrayBuffer: async () => new ArrayBuffer(0) });
    await expect(loadImageResult("https://example.com/b.png")).resolves.toMatchObject({ kind: "failed" });
    fetchMock.mockRejectedValueOnce(new Error("The operation was aborted due to timeout"));
    await expect(loadImageResult("https://example.com/c.png")).resolves.toMatchObject({ kind: "failed" });
  });

  it("names the network error behind a bare 'fetch failed'", async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } }));
    await expect(loadImageResult("https://example.com/d.png")).resolves.toEqual({ kind: "failed", reason: "fetch failed: ECONNRESET" });
  });

  it("bounds every fetch with a timeout signal", async () => {
    await loadImageResult("https://example.com/a.png");
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal).toBeDefined();
  });
});

describe("createImageLoader", () => {
  const GONE: ImageResult = { kind: "gone", reason: "HTTP 404" };

  it("fetches each URL once per loader, however many tones ask", async () => {
    const load = jest.fn(async (): Promise<ImageResult> => GONE);
    const loader = createImageLoader(load, 0);
    await Promise.all([loader("u1"), loader("u1"), loader("u1")]);
    await loader("u2");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("stops retrying once a load succeeds or is really gone", async () => {
    const load = jest.fn<Promise<ImageResult>, [string]>().mockResolvedValueOnce({ kind: "failed", reason: "HTTP 429" }).mockResolvedValueOnce(GONE);
    const loader = createImageLoader(load, 0);
    await expect(loader("u1")).resolves.toEqual(GONE);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("gives a load that keeps failing three retries, then reports the failure", async () => {
    const load = jest.fn(async (): Promise<ImageResult> => ({ kind: "failed", reason: "fetch failed: ECONNRESET" }));
    const loader = createImageLoader(load, 0);
    await expect(loader("u1")).resolves.toEqual({ kind: "failed", reason: "fetch failed: ECONNRESET" });
    expect(load).toHaveBeenCalledTimes(4);
  });
});

/**
 * NO CARD IS STORED WITH A PRIMARY PHOTO MISSING. A guest, speaker, show or
 * episode photo that did not load (a transient miss after the retries, or one
 * that is gone or not an image) stops the draw, so the good card already in
 * storage stays and the reason is logged by the caller. Placeholder art (the
 * mark's initials) is drawn for an entity with no photo, and for a dead fan
 * avatar (deadPhotos.test.ts).
 */
describe("renderCardJpeg", () => {
  const ITEM: CandidateData = {
    kind: "nomination-default",
    data: {
      guest: { name: "Michael Saylor", imageUrl: "https://example.com/face.png" },
      podcast: { name: "The Joe Rogan Experience", imageUrl: "https://example.com/show.png" },
      votes: 12,
      tone: "default",
    },
  };
  const real = (url: string) => loadImageResult(url);

  it.each([
    ["failed", { kind: "failed", reason: "HTTP 429" }, /face\.png \(HTTP 429\)/],
    ["gone", { kind: "gone", reason: "HTTP 404" }, /face\.png \(HTTP 404\)/],
    ["not an image", { kind: "gone", reason: "not an image" }, /face\.png \(not an image\)/],
  ] as const)("refuses to draw when a photo is %s, so the stored card stays", async (_label, miss, reason) => {
    const loader = async (url: string): Promise<ImageResult> => (url.includes("face") ? miss : real(url));
    await expect(renderCardJpeg(ITEM, {}, loader)).rejects.toThrow(reason);
  });

  it("draws the designed placeholder for an entity with no photo", async () => {
    const noPhotos: CandidateData = { ...ITEM, data: { ...ITEM.data, guest: { ...ITEM.data.guest, imageUrl: null }, podcast: { ...ITEM.data.podcast, imageUrl: null } } } as CandidateData;
    const jpeg = await renderCardJpeg(noPhotos, {}, real);
    expect(jpeg.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  });
});
