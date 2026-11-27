/** @jest-environment node */
/**
 * The product API's reads (the orchestrator, `Authorization: Bearer <PRODUCT_API_KEY>`), HTTP cases
 * only: method, key, input, the envelope and its status. The reads themselves run on PGlite
 * (services/__tests__/pglite/productApi.pglite.ts); here the services are mocked.
 */
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/admin/product", () => ({ nominationSnapshot: jest.fn(), nominationSeedingStatus: jest.fn() }));
jest.mock("@/services/seeding", () => ({
  ...jest.requireActual("@/services/seeding/overview"),
  seedingOverview: jest.fn(async () => ({ rows: [], total: 0 })),
}));

import { AppError } from "@/lib/errors";
import { callRoute, type RouteModule } from "@/__tests__/helpers/apiRoute";
import { nominationSeedingStatus, nominationSnapshot } from "@/services/admin/product";
import { seedingOverview } from "@/services/seeding";
import * as snapshotRoute from "@/app/api/v2/product/nominations/[slug]/[handle]/route";
import * as statusRoute from "@/app/api/v2/product/nominations/[slug]/[handle]/seeding-status/route";
import * as overviewRoute from "@/app/api/v2/product/seeding/overview/route";

const KEY = "product-key";
const auth = { authorization: `Bearer ${KEY}` };
const params = { slug: "the-show", handle: "@jane" };
const call = (route: unknown, path: string, headers: Record<string, string> = auth, method: "GET" | "POST" = "GET") =>
  callRoute(route as RouteModule, { method, path, params, headers });

beforeEach(() => {
  jest.clearAllMocks();
  process.env.PRODUCT_API_KEY = KEY;
});

describe("GET /api/v2/product/nominations/:slug/:handle", () => {
  const path = "/api/v2/product/nominations/the-show/@jane";

  it("refuses a missing or wrong key with 401 before reading", async () => {
    expect((await call(snapshotRoute, path, {})).status).toBe(401);
    const wrong = await call(snapshotRoute, path, { authorization: "Bearer nope" });
    expect(wrong.status).toBe(401);
    expect(JSON.parse(wrong.body)).toMatchObject({ success: false, error: "unauthorized" });
    expect(nominationSnapshot).not.toHaveBeenCalled();
  });

  it("answers the snapshot in the envelope, from the route's params", async () => {
    (nominationSnapshot as jest.Mock).mockResolvedValueOnce({ page_url: "x" });
    const res = await call(snapshotRoute, path);
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ success: true, data: { page_url: "x" }, error: null });
    expect(nominationSnapshot).toHaveBeenCalledWith("db", expect.objectContaining({ slug: "the-show", handle: "@jane" }));
  });

  it("an unknown pair is 404; the preflight answers 200", async () => {
    (nominationSnapshot as jest.Mock).mockRejectedValueOnce(new AppError("not_found"));
    expect((await call(snapshotRoute, path)).status).toBe(404);
    expect((await callRoute(snapshotRoute as unknown as RouteModule, { method: "OPTIONS", path, params })).status).toBe(200);
  });
});

describe("GET …/seeding-status", () => {
  it("projects the checklist to the orchestrator's shape", async () => {
    (nominationSeedingStatus as jest.Mock).mockResolvedValueOnce({ sections: [{ id: "tags", label: "Tags", seeded: true }], lastSeededAt: "2026-10-01T00:00:00.000Z" });
    const res = await call(statusRoute, "/api/v2/product/nominations/the-show/@jane/seeding-status");
    expect(JSON.parse(res.body).data).toEqual({ sections: [{ name: "tags", seeded: true, last_seeded_at: null }], last_seeded_at: "2026-10-01T00:00:00.000Z" });
  });
});

describe("GET /api/v2/product/seeding/overview", () => {
  it("clamps and defaults the query as the RPC did", async () => {
    await call(overviewRoute, "/api/v2/product/seeding/overview?type=nope&limit=500&offset=-3&sort=sideways&search=%20jane%20");
    expect(seedingOverview).toHaveBeenCalledWith("db", { type: "all", search: "jane", limit: 100, offset: 0, sort: "recency_desc" });
    await call(overviewRoute, "/api/v2/product/seeding/overview");
    expect(seedingOverview).toHaveBeenLastCalledWith("db", { type: "all", search: null, limit: 50, offset: 0, sort: "recency_desc" });
  });

  it("a missing server key is a deployment bug: 500, never a pass", async () => {
    delete process.env.PRODUCT_API_KEY;
    jest.spyOn(console, "error").mockImplementation(() => {});
    expect((await call(overviewRoute, "/api/v2/product/seeding/overview")).status).toBe(500);
    expect(seedingOverview).not.toHaveBeenCalled();
  });
});
