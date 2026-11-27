import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/seed/handler";

jest.mock("@/lib/api/adminGate", () => ({
  requireHubAccess: jest.fn(() => Promise.resolve({ adminEmail: "a@dlogos.xyz", serviceClient: {}, role: "admin" })),
  ANY_PODCAST: Symbol("any podcast"),
}));
jest.mock("@/utils/authServer", () => ({
  getDeepAuthUserIds: jest.fn(() => Promise.resolve({ supabaseUserId: "uid-1", email: "a@dlogos.xyz" })),
}));
jest.mock("@/utils/admin/resolveAuthorId", () => ({
  resolveAuthorId: jest.fn(() => Promise.resolve("attr-1")),
}));
jest.mock("@/services/opsRunner", () => ({
  submitGeneration: jest.fn(),
  submitWrite: jest.fn(),
  getJob: jest.fn(),
  OpsRunnerError: class OpsRunnerError extends Error {},
}));

import { requireHubAccess as requireAdmin } from "@/lib/api/adminGate";
import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";
import { submitGeneration, submitWrite, getJob } from "@/services/opsRunner";

beforeEach(() => jest.clearAllMocks());

async function run(opts: Record<string, unknown>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>(opts as never);
  await handler(req, res);
  return res;
}

it("generate: submits with promptKey + forwarded context (hydration now happens inside ops-runner)", async () => {
  const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
  (submitGeneration as jest.Mock).mockResolvedValue({ jobId: "g1", deduped: false });
  const res = await run({
    method: "POST",
    body: { action: "generate", section_id: "why_this_matters", context: { podcast_id: "p1", x_handle: "@n" } },
  });
  expect(res._getStatusCode()).toBe(200);
  expect(submitGeneration).toHaveBeenCalledWith({
    promptKey: "nomination.why_this_matters",
    context: { podcast_id: "p1", x_handle: "@n" },
    providerOverride: undefined,
  });
  expect(JSON.parse(res._getData()).data).toEqual({ jobId: "g1", deduped: false });
  expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("\"event\":\"generate.submitted\",\"section_id\":\"why_this_matters\""));
  logSpy.mockRestore();
});

it("generate: 400 unknown section, nothing submitted", async () => {
  const res = await run({
    method: "POST",
    body: { action: "generate", section_id: "nope", context: { podcast_id: "p1", x_handle: "@n" } },
  });
  expect(res._getStatusCode()).toBe(400);
  expect(submitGeneration).not.toHaveBeenCalled();
});

it("generate: 400 missing context", async () => {
  const res = await run({ method: "POST", body: { action: "generate", section_id: "why_this_matters" } });
  expect(res._getStatusCode()).toBe(400);
  expect(submitGeneration).not.toHaveBeenCalled();
});

// NOTE: The old `data`/`formatRows` save path was removed in Phase C (Task 3).
// Queue-based save tests now live in seed.save.test.ts.

it("poll: returns job status", async () => {
  const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
  (getJob as jest.Mock).mockResolvedValue({ status: "succeeded", result: { ok: 1 } });
  const res = await run({ method: "GET", query: { jobId: "j1" } });
  expect(res._getStatusCode()).toBe(200);
  expect(getJob).toHaveBeenCalledWith("j1");
  expect(JSON.parse(res._getData()).data).toEqual({ status: "succeeded", result: { ok: 1 } });
  expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("\"event\":\"poll.succeeded\",\"jobId\":\"j1\""));
  logSpy.mockRestore();
});

it("poll: 400 when jobId missing", async () => {
  const res = await run({ method: "GET", query: {} });
  expect(res._getStatusCode()).toBe(400);
  expect(getJob).not.toHaveBeenCalled();
});

it("unknown action: 400", async () => {
  const res = await run({ method: "POST", body: { action: "frobnicate" } });
  expect(res._getStatusCode()).toBe(400);
});

it("bails when the admin gate fails", async () => {
  (requireAdmin as jest.Mock).mockResolvedValueOnce(null);
  await run({ method: "POST", body: { action: "generate", section_id: "why_this_matters", context: { podcast_id: "p1", x_handle: "@n" } } });
  expect(submitGeneration).not.toHaveBeenCalled();
});

it("save: 401 when supabaseUserId is absent", async () => {
  const { getDeepAuthUserIds } = require("@/utils/authServer");
  (getDeepAuthUserIds as jest.Mock).mockResolvedValueOnce({ supabaseUserId: undefined, email: "a@dlogos.xyz" });
  const res = await run({
    method: "POST",
    body: { action: "save", section_id: "why_this_matters", data: { why_this_matters: "X" }, context: { podcast_id: "p1", x_handle: "@n" } },
  });
  expect(res._getStatusCode()).toBe(401);
  expect(submitWrite).not.toHaveBeenCalled();
});

it("maps OpsRunnerError to 502", async () => {
  const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  const { OpsRunnerError } = require("@/services/opsRunner");
  (submitGeneration as jest.Mock).mockRejectedValueOnce(new OpsRunnerError("worker down"));
  const res = await run({
    method: "POST",
    body: { action: "generate", section_id: "why_this_matters", context: { podcast_id: "p1", x_handle: "@n" } },
  });
  expect(res._getStatusCode()).toBe(502);
  expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("\"event\":\"ops_runner.error\""));
  errorSpy.mockRestore();
});
