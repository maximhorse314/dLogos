/** @jest-environment node */
import type { NextApiRequest, NextApiResponse } from "next";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/authServer", () => ({
  getDeepAuthUserIds: jest.fn(),
}));

let terminals: Array<{ data?: unknown; error?: unknown }> = [];
function dequeueTerminal() {
  return terminals.shift() ?? { data: [], error: null };
}

function makeChain() {
  const chain: any = new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === "then") {
        const t = dequeueTerminal();
        return (resolve: (v: unknown) => void) => resolve(t);
      }
      return () => chain;
    },
    apply() {
      return chain;
    },
  });
  return chain;
}

const fromMock = jest.fn(() => makeChain());

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(() => ({ from: fromMock })),
}));

import * as handlerRoute from "@/app/api/v2/notifications/[id]/route";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

function makeReqRes(
  method: string,
  id: string | undefined,
  body: unknown = {},
) {
  const req = {
    method,
    query: { id },
    headers: {},
    body,
  } as unknown as NextApiRequest;
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  return { req, res: { status } as unknown as NextApiResponse, status, json };
}

beforeEach(() => {
  jest.clearAllMocks();
  terminals = [];
  (getDeepAuthUserIds as jest.Mock).mockResolvedValue({
    supabaseUserId: "user-1",
  });
});

describe("PATCH /api/v2/notifications/:id", () => {
  it("marks notification read for the current user", async () => {
    terminals = [{ data: [{ id: 42 }], error: null }];
    const { req, res, status, json } = makeReqRes("PATCH", "42", { read: true });
    await (handler as any)(req, res);
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: expect.objectContaining({ id: 42, read: true }),
      }),
    );
  });

  it("returns 400 if id is missing", async () => {
    const { req, res, status } = makeReqRes("PATCH", undefined, { read: true });
    await (handler as any)(req, res);
    expect(status).toHaveBeenCalledWith(400);
  });

  it("returns 404 if no row was updated", async () => {
    terminals = [{ data: [], error: null }];
    const { req, res, status, json } = makeReqRes("PATCH", "99", { read: true });
    await (handler as any)(req, res);
    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false }),
    );
  });

  it("returns a stable code, not the raw DB error text, on a database failure", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    terminals = [{ data: null, error: { message: "relation \"notifications\" does not exist" } }];
    const { req, res, status, json } = makeReqRes("PATCH", "42", { read: true });
    await (handler as any)(req, res);
    expect(status).toHaveBeenCalledWith(500);
    const body = json.mock.calls[0][0];
    expect(body).toEqual(
      expect.objectContaining({ success: false, error: "notification_update_failed" }),
    );
    expect(JSON.stringify(body)).not.toContain("relation");
  });

  it("returns 404 when caller has no supabase auth (wallet-only)", async () => {
    (getDeepAuthUserIds as jest.Mock).mockResolvedValueOnce({
      supabaseUserId: undefined,
    });
    const { req, res, status } = makeReqRes("PATCH", "1", { read: true });
    await (handler as any)(req, res);
    expect(status).toHaveBeenCalledWith(404);
  });

  it("returns 405 for non-PATCH methods", async () => {
    const { req, res, status } = makeReqRes("GET", "1");
    await (handler as any)(req, res);
    expect(status).toHaveBeenCalledWith(405);
  });
});
