/**
 * @jest-environment node
 */
// A profile address no profile has is a real 404, decided in the proxy: the profile page streams
// its frame first, so its own notFound() can only send 200 + noindex (docs/routes/profile.md).
import { NextRequest } from "next/server";

const hasProfileAt = jest.fn();
const db = { drizzle: true };
const answer = (exists: boolean) => exists;

jest.mock("@/db/client", () => ({
  getDb: () => Promise.reject(new Error("the proxy must not open the pages' pool")),
  getProxyDb: async () => db,
  markProxyProcess: () => undefined,
}));
jest.mock("@/services/profiles", () => ({
  ...jest.requireActual("@/services/profiles"),
  hasProfileAt: (...args: unknown[]) => hasProfileAt(...args),
}));

// Loaded after the mocks.
const { proxy } = require("@/proxy") as typeof import("@/proxy");

const rewriteOf = async (path: string, method = "GET") =>
  (await proxy(new NextRequest(`https://dlogos.xyz${path}`, { method }))).headers.get("x-middleware-rewrite");

beforeEach(() => hasProfileAt.mockReset());
afterEach(() => jest.restoreAllMocks());

describe("proxy: profile addresses", () => {
  it("rewrites an unknown username and an unknown /profiles/<slug> to the 404", async () => {
    hasProfileAt.mockResolvedValue(answer(false));
    expect(await rewriteOf("/unknown-user-1")).toBe("https://dlogos.xyz/404");
    expect(await rewriteOf("/profiles/unknown-user-2")).toBe("https://dlogos.xyz/404");
    expect(hasProfileAt).toHaveBeenCalledWith(db, { slug: "unknown-user-1", username: "unknown-user-1", xHandle: "@unknown-user-1" });
  });

  it("keeps the 404 out of the index", async () => {
    hasProfileAt.mockResolvedValue(answer(false));
    const res = await proxy(new NextRequest("https://dlogos.xyz/unknown-user-5"));
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    // The rewrite carries the status itself: a CDN serves the prerendered /404 with 200.
    expect(res.status).toBe(404);
  });

  it("lets a known address through, and remembers it", async () => {
    hasProfileAt.mockResolvedValue(answer(true));
    expect(await rewriteOf("/known-user-1")).toBeNull();
    expect(await rewriteOf("/profiles/known-user-1")).toBeNull();
    expect(hasProfileAt).toHaveBeenCalledTimes(1);
  });

  it("never looks up a route, a deeper profile route, a file or a write", async () => {
    for (const path of ["/faq", "/home", "/podcasts/x", "/profiles/x/edit", "/manifest.json"]) {
      expect(await rewriteOf(path)).toBeNull();
    }
    expect(await rewriteOf("/unknown-user-3", "POST")).toBeNull();
    expect(hasProfileAt).not.toHaveBeenCalled();
  });

  it("leaves the request to the page when the lookup fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    hasProfileAt.mockRejectedValue(new Error("down"));
    expect(await rewriteOf("/unknown-user-4")).toBeNull();
  });
});
