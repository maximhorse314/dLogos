/** @jest-environment node */
// The blog sitemap's HTTP shape (its read runs on PGlite: services/__tests__/pglite/blog.pglite.ts).
import { callRoute, closeContractServer, type RouteModule } from "@/__tests__/helpers/apiRoute";

const listSitemapPosts = jest.fn();
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/blog", () => ({ listSitemapPosts: (...a: unknown[]) => listSitemapPosts(...a) }));

const route = require("@/app/api/sitemap-blog.xml/route") as RouteModule;

async function get() {
  return callRoute(route, { method: "GET", path: "/api/sitemap-blog.xml", headers: { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" } });
}

afterAll(async () => {
  await closeContractServer();
});

describe("GET /api/sitemap-blog.xml", () => {
  it("lists each published post for a crawler, cached at the edge", async () => {
    listSitemapPosts.mockResolvedValueOnce([{ slug: "a post", updatedAt: "2026-10-01T00:00:00Z", publishedAt: null }]);
    const out = await get();
    expect(out.status).toBe(200);
    expect(out.headers["content-type"]).toBe("text/xml");
    expect(out.headers["cache-control"]).toBe("public, s-maxage=1200, stale-while-revalidate=600");
    expect(out.body).toContain("/blog/a%20post</loc>");
    expect(out.body).toContain("<lastmod>2026-10-01T00:00:00Z</lastmod>");
  });

  it("answers an empty urlset when the read fails", async () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => undefined);
    listSitemapPosts.mockRejectedValueOnce(new Error("down"));
    const out = await get();
    expect(out.status).toBe(200);
    expect(out.body).not.toContain("<url>");
    quiet.mockRestore();
  });
});
