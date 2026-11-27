/**
 * @jest-environment node
 */
// The proxy runs only where its check is needed (docs/features/auth/playbook.md "The proxy"): the
// pitch and vision gate, the podcastshaper.com host, `/d/<alias>` and the profile addresses. Every
// other page skips it. The matcher is compiled here by Next's own build code, so these cases are
// what the deployment matches.
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";

jest.mock("@/db/client", () => ({
  getDb: () => Promise.reject(new Error("the proxy must not open the pages' pool")),
  getProxyDb: () => Promise.reject(new Error("no read expected")),
  markProxyProcess: () => undefined,
}));

// Loaded after the mock.
const { proxy, config } = require("@/proxy") as typeof import("@/proxy");
const { getMiddlewareMatchers } = require("next/dist/build/analysis/get-page-static-info");
const { getMiddlewareRouteMatcher } = require("next/dist/shared/lib/router/utils/middleware-route-matcher");
const { PROFILE_CATCH_ALL_PATTERN } = require("@/constants/profileCatchAll");

type Matcher = (pathname: string, req: { headers: Record<string, string>; cookies: Record<string, string> }, query: Record<string, string>) => boolean;
const matches: Matcher = getMiddlewareRouteMatcher(getMiddlewareMatchers(config.matcher, {}));
const runs = (pathname: string, host = "dlogos.xyz") => matches(pathname, { headers: { host }, cookies: {} }, {});

/** The top-level route folders of the App Router (route groups opened, `_private` and `[param]` skipped). */
function topLevelRoutes(): string[] {
  const app = path.resolve(__dirname, "../app");
  const groups = ["(app)", "(standalone)", "(app)/(home)"];
  return groups.flatMap((group) =>
    fs
      .readdirSync(path.join(app, group), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !/^[_([]/.test(entry.name))
      .map((entry) => entry.name),
  );
}

describe("proxy matcher: where the proxy runs", () => {
  it("runs on the password-gated paths, in any letter case", () => {
    for (const p of ["/pitch", "/pitch.pdf", "/vision", "/vision.html", "/PITCH", "/Pitch.PDF", "/ViSiOn", "/VISION.HTML"]) {
      expect([p, runs(p)]).toEqual([p, true]);
    }
  });

  it("runs on short links and profile addresses", () => {
    for (const p of ["/d/some-alias", "/profiles/someone", "/someone", "/some_one-2", "/%40handle", "/d"]) {
      expect([p, runs(p)]).toEqual([p, true]);
    }
  });

  it("runs on every path of the podcastshaper.com host (and podcastshaper.local in dev), assets aside", () => {
    for (const host of ["podcastshaper.com", "www.podcastshaper.com", "podcastshaper.local:3000"]) {
      for (const p of ["/", "/nominate", "/nominate/comment", "/podcasts/x/guests/y", "/api/v2/topics"]) {
        expect([host, p, runs(p, host)]).toEqual([host, p, true]);
      }
      expect(runs("/_next/static/chunks/main.js", host)).toBe(false);
      expect(runs("/podcastshaper_logo_black.svg", host)).toBe(false);
    }
    expect(runs("/", "notpodcastshaper.com")).toBe(false);
  });

  it("skips every other page: the home, the detail pages, the flows, the API, files", () => {
    const skipped = [
      "/",
      "/home",
      "/podcasts",
      "/podcasts/the-show",
      "/podcasts/the-show/guests/someone",
      "/podcasts/the-show/episodes/ep-1",
      "/profiles/someone/edit",
      "/nominate",
      "/nominate/comment",
      "/password-login",
      "/pitch/slide-1.png",
      "/api/v2/topics",
      "/_next/static/chunks/main.js",
      "/_next/image",
      "/robots.txt",
      "/sw.js",
      "/favicon.png",
      "/sitemap.xml",
      "/pledges/abc/complete",
      "/c/some-catalyst",
      "/d/some-alias/extra",
    ];
    for (const p of skipped) expect([p, runs(p)]).toEqual([p, false]);
    // Next adds a `.json` data suffix to every matcher, so `/<word>.json` reaches the proxy; a dotted
    // segment is never looked up (`profileAddressOf`), so it goes straight through.
    expect(runs("/manifest.json")).toBe(true);
  });

  it("skips every top-level route (a new route must be listed in constants/profileCatchAll.js)", () => {
    // `/d` and `/c` hold only nested routes; alone they are profile addresses, as in the rewrite.
    const routes = topLevelRoutes().filter((name) => name !== "d" && name !== "c");
    expect(routes.length).toBeGreaterThan(20);
    for (const name of routes) expect([name, runs(`/${name}`)]).toEqual([name, false]);
  });

  it("lists the profile catch-all's routes exactly (the matcher is a static string; this pins it)", () => {
    const lookahead = String(PROFILE_CATCH_ALL_PATTERN).replace(/\.\*$/, "");
    expect(config.matcher).toContain(`/:username(${lookahead}[^/.]+)`);
  });
});

describe("proxy: what it does where it runs", () => {
  const respond = (url: string, cookie?: string) =>
    proxy(new NextRequest(url, { headers: { host: new URL(url).host, ...(cookie ? { cookie } : {}) } }));

  it("sends a pitch or vision visitor without the cookie to the gate, uncached", async () => {
    for (const p of ["/pitch", "/PITCH.pdf", "/vision.html"]) {
      const res = await respond(`https://dlogos.xyz${p}`);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe(`https://dlogos.xyz/password-login?redirect=${encodeURIComponent(p.toLowerCase())}`);
      expect(res.headers.get("cache-control")).toBe("private, no-store, must-revalidate");
    }
  });

  it("lets a visitor with the site-access cookie through to the deck", async () => {
    const res = await respond("https://dlogos.xyz/pitch", "site-access=granted");
    expect(res.headers.get("location")).toBeNull();
    expect(res.status).toBe(200);
  });

  it("routes podcastshaper.com: the root to the flow, the flow and API through, the rest to dlogos.xyz", async () => {
    expect((await respond("https://podcastshaper.com/?podcast=x")).headers.get("x-middleware-rewrite")).toBe("https://podcastshaper.com/nominate?podcast=x");
    expect((await respond("https://podcastshaper.com/nominate/comment")).headers.get("location")).toBeNull();
    expect((await respond("https://podcastshaper.com/api/v2/topics")).headers.get("location")).toBeNull();
    const out = await respond("https://podcastshaper.com/podcasts/x?y=1");
    expect(out.status).toBe(302);
    expect(out.headers.get("location")).toBe("https://dlogos.xyz/podcasts/x?y=1");
    // The pitch gate is dlogos.xyz's: on this host /pitch goes there first, as before.
    expect((await respond("https://podcastshaper.com/pitch")).headers.get("location")).toBe("https://dlogos.xyz/pitch");
  });

  it("lets a dotted top-level path through without a read", async () => {
    expect((await respond("https://dlogos.xyz/manifest.json")).headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("no longer redirects / or writes the auth hint (the pages do)", async () => {
    const res = await respond("https://dlogos.xyz/", "dlogos_user=anything; dlogos_signed_in=1");
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.getSetCookie()).toEqual([]);
  });
});
