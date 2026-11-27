/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

/**
 * The public upload route takes per-fan cards only. A page's stored og:image
 * (registry codes) and the admin custom slots are refused before anything is
 * parsed into storage: those are drawn on the server.
 */
jest.mock("@/utils/apiSecurity", () => ({ withPublicReadApi: jest.fn(async () => ({ success: true })) }));
const upload = jest.fn(async () => ({ error: null }));
jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: () => ({ storage: { from: () => ({ upload }) } }),
}));
let fields: Record<string, string> = {};
jest.mock("formidable", () => () => ({
  parse: (_req: unknown, cb: (e: unknown, f: unknown, files: unknown) => void) =>
    cb(null, fields, { file: { filepath: "/tmp/none" } }),
}));
jest.mock("fs", () => ({ ...jest.requireActual("fs"), readFileSync: () => Buffer.from("jpg"), unlink: () => {} }));

import * as handlerRoute from "@/app/api/v2/share-image/upload/route";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

async function post(f: Record<string, string>) {
  fields = f;
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "POST" });
  await handler(req, res);
  return res._getStatusCode();
}

beforeEach(() => jest.clearAllMocks());

it.each(["gd", "GC", "gh", "pd", "sd", "c3", "gdd", "gdh", "pdd", "sdd"])("refuses the reserved code %s", async (code) => {
  const status = await post({ templateType: "guest", templateParam: code, podcastSlug: "jre", xHandle: "saylor" });
  expect(status).toBe(403);
  expect(upload).not.toHaveBeenCalled();
});

it("still takes a per-fan card's own param", async () => {
  const status = await post({ templateType: "guest", templateParam: "a3f8b2c1", podcastSlug: "jre", xHandle: "saylor" });
  expect(status).toBe(200);
  expect(upload).toHaveBeenCalledWith("share/guest/jre/saylor/a3f8b2c1.jpg", expect.anything(), expect.anything());
});
