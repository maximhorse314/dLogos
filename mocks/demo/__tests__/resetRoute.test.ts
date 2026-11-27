/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as resetRoute from "@/app/api/dev/reset/route";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";
import { getDemoStore } from "../store";

// PGlite itself is covered by `services/__tests__/pglite/demoMirror.pglite.ts`.
jest.mock("@/db/demo", () => ({ resetDemoDb: jest.fn().mockResolvedValue(undefined), getDemoDb: jest.fn().mockResolvedValue({}) }));
import { resetDemoDb } from "@/db/demo";

const handler = routeAsPagesHandler(resetRoute);

afterEach(() => {
  delete process.env.DEMO_MODE;
});

describe("POST /api/dev/reset", () => {
  it("404s when demo mode is off (route invisible in real deployments)", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "POST" });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(404);
  });

  it("resets mutated tables back to the fixture baseline", async () => {
    process.env.DEMO_MODE = "1";
    // Seed via the same path the route uses, then mutate.
    const { req: r1, res: s1 } = createMocks<NextApiRequest, NextApiResponse>({ method: "POST" });
    await handler(r1, s1); // first call seeds + resets
    const store = getDemoStore();
    const baseline = store.table("nomination_signatures").length;
    store.table("nomination_signatures").push({ id: "tmp-sig" });
    expect(store.table("nomination_signatures").length).toBe(baseline + 1);

    const { req: r2, res: s2 } = createMocks<NextApiRequest, NextApiResponse>({ method: "POST" });
    await handler(r2, s2);
    expect(s2._getStatusCode()).toBe(200);
    expect(store.table("nomination_signatures").length).toBe(baseline);
    expect(resetDemoDb).toHaveBeenCalled();
    const body = JSON.parse(s2._getData());
    expect(body.success).toBe(true);
  });

  it("rejects non-POST methods", async () => {
    process.env.DEMO_MODE = "1";
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET" });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(405);
  });
});
