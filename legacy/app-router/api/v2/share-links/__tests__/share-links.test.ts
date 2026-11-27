/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/share-links/route";

jest.mock("@/utils/apiSecurity", () => ({ withPublicReadApi: jest.fn(async () => ({ success: true })) }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: jest.fn() }));
jest.mock("../resolveShareRefs", () => ({ resolveShareRefs: jest.fn() }));
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { resolveShareRefs } from "../resolveShareRefs";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * The rules that matter: the answer is the VIEW's winner per key (never a guess),
 * a key with no link answers null rather than an error, a fresh read is never
 * cached by the CDN, and a driver error never reaches the response.
 */
const POD = "10000000-0000-4000-8000-000000000001";
const PRO = "20000000-0000-4000-8000-000000000002";
const NOM_KEY = `nomination~${POD}~@saylor`;

/** A chain that records filters and resolves with `rows` for the view. */
function client(rows: unknown[], error: unknown = null) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in"]) b[m] = jest.fn(() => b);
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows, error }).then(resolve);
  return { from: jest.fn(() => b) };
}

async function call(query: Record<string, string>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET", query });
  await handler(req, res);
  return res;
}

beforeEach(() => {
  (resolveShareRefs as jest.Mock).mockResolvedValue(new Map([[NOM_KEY, { podcastId: POD, profileId: PRO }]]));
});

it("answers the winning alias per key", async () => {
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(
    client([{ entity_type: "nomination", podcast_id: POD, profile_id: PRO, alias: "michael-on-joe-rogan-experience" }]),
  );
  const res = await call({ refs: NOM_KEY });
  expect(res._getStatusCode()).toBe(200);
  expect(res._getJSONData().data.links[NOM_KEY]).toEqual({
    alias: "michael-on-joe-rogan-experience",
    url: "https://dlogos.xyz/d/michael-on-joe-rogan-experience",
    label: "dlogos.xyz/d/michael-on-joe-rogan-experience",
  });
  expect(res.getHeader("Cache-Control")).toBe("public, s-maxage=60, stale-while-revalidate=300");
});

it("answers null for a key with no link, and no-store when asked for a fresh read", async () => {
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client([]));
  const res = await call({ refs: NOM_KEY, fresh: "1" });
  expect(res._getJSONData().data.links[NOM_KEY]).toBeNull();
  expect(res.getHeader("Cache-Control")).toBe("no-store");
});

it("does not pair a link with the wrong nominee on the same show", async () => {
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(
    client([{ entity_type: "nomination", podcast_id: POD, profile_id: "someone-else", alias: "other-on-jre" }]),
  );
  const res = await call({ refs: NOM_KEY });
  expect(res._getJSONData().data.links[NOM_KEY]).toBeNull();
});

it("rejects a request with no usable ref", async () => {
  const res = await call({ refs: "nope" });
  expect(res._getStatusCode()).toBe(400);
  expect(res._getJSONData()).toMatchObject({ success: false, error: "bad_request" });
});

it("rejects more than 50 refs", async () => {
  const refs = Array.from({ length: 51 }, (_, i) => `podcast~p${i}~`).join(",");
  const res = await call({ refs });
  expect(res._getStatusCode()).toBe(400);
});

it("does not leak a driver error", async () => {
  const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client([], { message: "relation does not exist" }));
  const res = await call({ refs: NOM_KEY });
  expect(res._getStatusCode()).toBe(500);
  expect(JSON.stringify(res._getJSONData())).not.toContain("relation");
  expect(errorSpy).toHaveBeenCalledWith("[share-links GET] read failed:", { message: "relation does not exist" });
  errorSpy.mockRestore();
});
