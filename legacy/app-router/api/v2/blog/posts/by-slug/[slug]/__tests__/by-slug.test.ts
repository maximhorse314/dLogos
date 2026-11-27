/** @jest-environment node */
// The by-slug route's HTTP-only cases through the route handler. Its contract on the demo fixtures
// (published, draft, archived, unknown) runs on PGlite: services/__tests__/pglite/blogBySlugRoute.pglite.ts.
import { callRoute, closeContractServer, type RouteModule } from "@/__tests__/helpers/apiRoute";
import { BY_SLUG, PUBLISHED_SLUG } from "@/__tests__/helpers/blogPostBySlug";

const getBlogPostGate = jest.fn();
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/blog", () => ({ getBlogPostGate: (...args: unknown[]) => getBlogPostGate(...args) }));

const route = require("@/app/api/v2/blog/posts/by-slug/[slug]/route") as RouteModule;

let ip = 0;
async function get(slug: string, method: "GET" | "POST" = "GET") {
  const out = await callRoute(route, { method, path: `${BY_SLUG}/${slug}`, params: { slug }, headers: { "x-forwarded-for": `10.30.0.${++ip}` } });
  return { status: out.status, body: JSON.parse(out.body) };
}

afterAll(async () => {
  await closeContractServer();
});

describe("GET /api/v2/blog/posts/by-slug/[slug]", () => {
  it("answers a failed read with 500, never a 404", async () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => {});
    getBlogPostGate.mockResolvedValueOnce({ status: 500, body: { success: false, data: null, message: "x", error: "blog_post_read_failed" } });
    try {
      expect(await get(PUBLISHED_SLUG)).toEqual({ status: 500, body: { success: false, error: "internal_error", message: "Something went wrong. Please try again." } });
      expect(quiet).toHaveBeenCalledTimes(1);
    } finally {
      quiet.mockRestore();
    }
  });

  it("refuses other methods", async () => {
    expect(await get(PUBLISHED_SLUG, "POST")).toEqual({ status: 405, body: { success: false, error: "Method POST Not Allowed" } });
  });
});
