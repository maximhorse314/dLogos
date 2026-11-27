/**
 * @jest-environment node
 */
// A `/d/<alias>` short link, and an event's (`/d/beyond-tomorrow`, …), is answered by the proxy with
// its one read: a hit is the 307 to the destination, a miss a real 404 (the page streams the root
// layout's static shell first, so its own notFound() can only send 200). A failed read leaves the
// request to the page. The answer is kept per instance for 60 s (a miss 10 s) (docs/routes/flow-pages.md).
// Each test uses its own paths: the memo outlives a test.
import { NextRequest } from "next/server";
import type { AliasRow } from "@/lib/urlAliases/destination";
import { PODCAST_EVENTS } from "@/constants/podcastEvents";

const findAlias = jest.fn();
const hasProfileAt = jest.fn();
const getPodcastGate = jest.fn();
const db = { drizzle: true };

const markProxyProcess = jest.fn();
// The proxy reads through its own one-connection client, never the pages' pool (db/client.ts `getProxyDb`).
jest.mock("@/db/client", () => ({
  getDb: () => Promise.reject(new Error("the proxy must not open the pages' pool")),
  getProxyDb: async () => db,
  markProxyProcess: () => markProxyProcess(),
}));
jest.mock("@/services/shareLinks", () => ({ findAlias: (...args: unknown[]) => findAlias(...args) }));
jest.mock("@/services/podcasts", () => ({ getPodcastGate: (...args: unknown[]) => getPodcastGate(...args) }));
jest.mock("@/services/profiles", () => ({
  ...jest.requireActual("@/services/profiles"),
  hasProfileAt: (...args: unknown[]) => hasProfileAt(...args),
}));

// Loaded after the mocks.
const { proxy } = require("@/proxy") as typeof import("@/proxy");

const ROW: AliasRow = { entity_type: "podcast", disabled: false, podcast: { slug: "dwarkesh" }, profile: null };
const NOMINATION: AliasRow = {
  entity_type: "nomination",
  disabled: false,
  podcast: { slug: "joe-rogan-experience" },
  profile: { slug: "john-carmack" },
};

const respond = (path: string, method = "GET") => proxy(new NextRequest(`https://dlogos.xyz${path}`, { method }));

/** The proxy let the request through to the page: no rewrite, no redirect. */
const passedThrough = (res: Response) =>
  res.headers.get("x-middleware-next") === "1" && !res.headers.get("location") && !res.headers.get("x-middleware-rewrite");

const expect404 = (res: Response) => {
  expect(res.headers.get("x-middleware-rewrite")).toBe("https://dlogos.xyz/404");
  // The rewrite carries the status itself: a CDN serves the prerendered /404 with 200.
  expect(res.status).toBe(404);
  expect(res.headers.get("x-robots-tag")).toBe("noindex");
};

beforeEach(() => {
  findAlias.mockReset();
  hasProfileAt.mockReset();
  getPodcastGate.mockReset();
  // `/d` alone is a profile address: an existing one, so the request goes through.
  hasProfileAt.mockResolvedValue(true);
});
afterEach(() => jest.restoreAllMocks());

describe("proxy: /d/<alias> short links", () => {
  it("marks its process as the proxy's (no pool warm-up) and reads the alias on the proxy's client", async () => {
    expect(markProxyProcess).toHaveBeenCalledTimes(1);
    findAlias.mockResolvedValueOnce(ROW);
    await respond("/d/some-alias");
    expect(findAlias).toHaveBeenCalledTimes(1);
    expect(findAlias).toHaveBeenCalledWith(db, "some-alias");
  });

  it("answers a hit with the 307, normalized like the page, never cached", async () => {
    findAlias.mockResolvedValue(ROW);
    const res = await respond("/d/%20DWARKESH%20");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://dlogos.xyz/podcasts/dwarkesh");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(findAlias).toHaveBeenCalledWith(db, "dwarkesh");
    expect(hasProfileAt).not.toHaveBeenCalled();
  });

  it("passes the visitor's query through minus `alias`, repeated keys kept, as the page does", async () => {
    findAlias.mockResolvedValue(NOMINATION);
    const res = await respond("/d/john-on-joe-rogan-experience?ref=abc&alias=zz&t=1&t=2");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://dlogos.xyz/podcasts/joe-rogan-experience/guests/john-carmack?ref=abc&t=1&t=2",
    );
  });

  it("answers HEAD like GET", async () => {
    findAlias.mockResolvedValue(ROW);
    const res = await respond("/d/dwarkesh-head", "HEAD");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://dlogos.xyz/podcasts/dwarkesh");
  });

  it("rewrites an unknown, a disabled and a dangling alias to the 404, with the status and noindex", async () => {
    const rows = [null, { ...ROW, disabled: true }, { ...ROW, podcast: null }, { ...NOMINATION, profile: null }];
    for (let i = 0; i < rows.length; i += 1) {
      findAlias.mockResolvedValueOnce(rows[i]);
      expect404(await respond(`/d/nope-${i}`));
    }
    expect(findAlias).toHaveBeenCalledTimes(rows.length);
    expect(findAlias).toHaveBeenCalledWith(db, "nope-0");
    expect(hasProfileAt).not.toHaveBeenCalled();
  });

  it("rewrites a blank alias to the 404 without a read", async () => {
    expect404(await respond("/d/%20%20"));
    expect(findAlias).not.toHaveBeenCalled();
  });

  it("never looks up a deeper path or a write", async () => {
    for (const path of ["/d/a/b", "/d"]) {
      expect(passedThrough(await respond(path))).toBe(true);
    }
    expect(passedThrough(await respond("/d/nope-zz", "POST"))).toBe(true);
    expect(passedThrough(await respond("/d/beyond-tomorrow", "POST"))).toBe(true);
    expect(findAlias).not.toHaveBeenCalled();
    expect(getPodcastGate).not.toHaveBeenCalled();
  });

  it("leaves the request to the page when the read fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    findAlias.mockRejectedValue(new Error("down"));
    expect(passedThrough(await respond("/d/down-1"))).toBe(true);
    expect(console.error).toHaveBeenCalled();
  });

  it("leaves the request to the page when the read times out", async () => {
    jest.useFakeTimers();
    try {
      jest.spyOn(console, "error").mockImplementation(() => {});
      findAlias.mockReturnValue(new Promise(() => {}));
      const pending = respond("/d/slow-1");
      await jest.advanceTimersByTimeAsync(1_000);
      expect(passedThrough(await pending)).toBe(true);
      expect(console.error).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("proxy: the short link memo", () => {
  it("answers a hit from memory for 60 s, then reads again (a re-pointed alias shows within the minute)", async () => {
    jest.useFakeTimers();
    try {
      findAlias.mockResolvedValueOnce(ROW).mockResolvedValueOnce(NOMINATION);
      expect((await respond("/d/memo-hit")).headers.get("location")).toBe("https://dlogos.xyz/podcasts/dwarkesh");
      jest.advanceTimersByTime(59_000);
      // The query is the visitor's own, never memoized.
      expect((await respond("/d/memo-hit?ref=x")).headers.get("location")).toBe("https://dlogos.xyz/podcasts/dwarkesh?ref=x");
      expect(findAlias).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(2_000);
      expect((await respond("/d/memo-hit")).headers.get("location")).toBe(
        "https://dlogos.xyz/podcasts/joe-rogan-experience/guests/john-carmack",
      );
      expect(findAlias).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps a miss for 10 s only, so a new alias answers soon", async () => {
    jest.useFakeTimers();
    try {
      findAlias.mockResolvedValueOnce(null).mockResolvedValueOnce(ROW);
      expect404(await respond("/d/memo-miss"));
      expect404(await respond("/d/memo-miss"));
      expect(findAlias).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(10_001);
      expect((await respond("/d/memo-miss")).status).toBe(307);
      expect(findAlias).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it("never keeps a failed read", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    findAlias.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(ROW);
    expect(passedThrough(await respond("/d/memo-down"))).toBe(true);
    expect((await respond("/d/memo-down")).status).toBe(307);
  });
});

describe("proxy: the events' short links", () => {
  const [panel, debate] = PODCAST_EVENTS;
  const GATE = { id: "p1", slug: "x" };

  it("answers with the 307 to the form under the first of the event's shows this database has, one read", async () => {
    getPodcastGate.mockResolvedValueOnce(GATE);
    const res = await respond(`${panel.shortPath}?utm_source=qr`);
    expect(res.status).toBe(307);
    // The page never carried the query; the proxy keeps that.
    expect(res.headers.get("location")).toBe(`https://dlogos.xyz/podcasts/${panel.podcastSlugs[0]}/${panel.path}`);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(getPodcastGate).toHaveBeenCalledTimes(1);
    expect(getPodcastGate).toHaveBeenCalledWith(db, { slug: panel.podcastSlugs[0] });
    expect(findAlias).not.toHaveBeenCalled();
  });

  it("falls back to the next slug (staging has the show under another one)", async () => {
    getPodcastGate.mockResolvedValueOnce(null).mockResolvedValueOnce(GATE);
    const res = await respond(debate.shortPath, "HEAD");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`https://dlogos.xyz/podcasts/${debate.podcastSlugs[1]}/${debate.path}`);
    expect(getPodcastGate).toHaveBeenLastCalledWith(db, { slug: debate.podcastSlugs[1] });
  });

  it("rewrites to the 404 when this database has none of the event's shows", async () => {
    getPodcastGate.mockResolvedValue(null);
    const { proxy: fresh } = loadFresh();
    expect404(await fresh(new NextRequest(`https://dlogos.xyz${panel.shortPath}`)));
    expect(getPodcastGate).toHaveBeenCalledTimes(panel.podcastSlugs.length);
  });

  it("leaves the request to the page when the read fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    getPodcastGate.mockRejectedValue(new Error("down"));
    const { proxy: fresh } = loadFresh();
    expect(passedThrough(await fresh(new NextRequest(`https://dlogos.xyz${panel.shortPath}`)))).toBe(true);
    expect(console.error).toHaveBeenCalled();
  });
});

/** The proxy with an empty memo (the event paths above are already kept by the first tests). */
function loadFresh(): typeof import("@/proxy") {
  let mod: typeof import("@/proxy") | undefined;
  jest.isolateModules(() => {
    mod = require("@/proxy") as typeof import("@/proxy");
  });
  return mod as typeof import("@/proxy");
}
