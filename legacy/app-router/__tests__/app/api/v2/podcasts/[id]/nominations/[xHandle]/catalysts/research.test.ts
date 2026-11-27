/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

const mockIsDemoMode = jest.fn(() => false);
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: () => mockIsDemoMode() }));
jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
}));
jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (error: string, message?: string) => ({ success: false, data: null, error, message }),
}));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: jest.fn(() => ({})) }));
const mockResolve = jest.fn();
jest.mock("@/services/nomineeProfileService", () => ({ resolveNomineeIdentifier: (id: string) => mockResolve(id) }));
const mockSubmit = jest.fn(async (_body: unknown) => ({ jobId: "j", deduped: false }));
const mockRunInBackground = jest.fn();
jest.mock("@/services/opsRunner", () => ({
  submitCatalystResearch: (b: unknown) => mockSubmit(b),
  runInBackground: (p: unknown) => mockRunInBackground(p),
}));
const mockTrigger = jest.fn();
let capturedSubmit: (() => void) | null = null;
jest.mock("@/services/catalystResearch", () => ({
  triggerCatalystResearch: (deps: unknown) => mockTrigger(deps),
  supabaseTriggerDeps: (_sb: unknown, _p: string, _n: string, submit: () => void) => {
    capturedSubmit = submit;
    return { submit };
  },
}));

import * as handlerRoute from "@/app/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/research/route";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const PODCAST = "00000000-0000-0000-0000-000000000001";

async function post(xHandle = "michael-saylor-62a357") {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "POST", query: { id: PODCAST, xHandle } });
  await handler(req, res);
  return { status: res._getStatusCode(), body: JSON.parse(res._getData()) };
}

describe("POST .../catalysts/research", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedSubmit = null;
    mockIsDemoMode.mockReturnValue(false);
    mockResolve.mockResolvedValue({ id: "nominee-1" });
  });

  it("answers done in demo mode without touching anything", async () => {
    mockIsDemoMode.mockReturnValue(true);
    const out = await post();
    expect(out).toMatchObject({ status: 200, body: { data: { status: "done" } } });
    expect(mockResolve).not.toHaveBeenCalled();
    expect(mockTrigger).not.toHaveBeenCalled();
  });

  it("404s an unknown nominee, resolving by slug (X-less nominees have no handle)", async () => {
    mockResolve.mockResolvedValue(null);
    const out = await post("some-xless-slug");
    expect(mockResolve).toHaveBeenCalledWith("some-xless-slug");
    expect(out).toMatchObject({ status: 404, body: { error: "nomination_not_found" } });
  });

  it("404s a pairing with no votes", async () => {
    mockTrigger.mockResolvedValue("not_found");
    expect((await post()).status).toBe(404);
  });

  it("hands a fresh claim to ops-runner in the background, by nominee profile id", async () => {
    mockTrigger.mockResolvedValue("claimed");
    const out = await post();
    expect(out).toMatchObject({ status: 200, body: { data: { status: "claimed" } } });
    capturedSubmit!();
    expect(mockSubmit).toHaveBeenCalledWith({ podcast_id: PODCAST, nominee_profile_id: "nominee-1" });
    expect(mockRunInBackground).toHaveBeenCalledTimes(1);
  });

  it.each(["ready", "running", "done", "cooldown", "capped"])("passes %s through", async (status) => {
    mockTrigger.mockResolvedValue(status);
    expect((await post()).body.data.status).toBe(status);
  });

  it("answers 500 with a user-facing message when the checks throw", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    mockTrigger.mockRejectedValue(new Error("db down"));
    const out = await post();
    expect(out.status).toBe(500);
    expect(out.body.error).toBe("catalyst_research_failed");
    expect(out.body.message).toBeTruthy();
    expect(errorSpy).toHaveBeenCalledWith("[catalysts/research] trigger failed:", expect.any(Error));
    errorSpy.mockRestore();
  });
});
