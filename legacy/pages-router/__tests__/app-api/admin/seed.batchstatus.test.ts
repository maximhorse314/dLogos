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

import { getJob } from "@/services/opsRunner";

beforeEach(() => jest.clearAllMocks());

async function run(opts: Record<string, unknown>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>(opts as never);
  await handler(req, res);
  return res;
}

describe("GET ?jobIds= batch status", () => {
  it("returns a map keyed by job id when all succeed", async () => {
    (getJob as jest.Mock)
      .mockResolvedValueOnce({ status: "succeeded", result: { ok: 1 }, error: null })
      .mockResolvedValueOnce({ status: "running", result: null, error: null });

    const res = await run({ method: "GET", query: { jobIds: "job-a,job-b" } });

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data).toEqual({
      "job-a": { status: "succeeded", result: { ok: 1 }, error: null },
      "job-b": { status: "running", result: null, error: null },
    });
    expect(getJob).toHaveBeenCalledTimes(2);
    expect(getJob).toHaveBeenCalledWith("job-a");
    expect(getJob).toHaveBeenCalledWith("job-b");
  });

  it("yields a failed entry for a rejected getJob without failing others", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    (getJob as jest.Mock)
      .mockResolvedValueOnce({ status: "succeeded", result: { ok: 1 }, error: null })
      .mockRejectedValueOnce(new Error("worker unreachable"));

    const res = await run({ method: "GET", query: { jobIds: "job-ok,job-bad" } });

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data["job-ok"]).toEqual({ status: "succeeded", result: { ok: 1 }, error: null });
    expect(body.data["job-bad"]).toEqual({ status: "failed", result: null, error: "job_status_poll_failed" });
    // The raw exception text stays server-side.
    expect(res._getData()).not.toContain("worker unreachable");
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("\"event\":\"poll.failed\",\"jobId\":\"job-bad\""));
    errorSpy.mockRestore();
  });

  it("trims whitespace from ids and ignores empty segments", async () => {
    (getJob as jest.Mock).mockResolvedValue({ status: "queued", result: null, error: null });

    const res = await run({ method: "GET", query: { jobIds: " job-a , , job-b " } });

    expect(res._getStatusCode()).toBe(200);
    expect(getJob).toHaveBeenCalledTimes(2);
    expect(getJob).toHaveBeenCalledWith("job-a");
    expect(getJob).toHaveBeenCalledWith("job-b");
  });

  it("caps the list at 50 ids", async () => {
    (getJob as jest.Mock).mockResolvedValue({ status: "queued", result: null, error: null });
    const ids = Array.from({ length: 60 }, (_, i) => `job-${i}`).join(",");

    const res = await run({ method: "GET", query: { jobIds: ids } });

    expect(res._getStatusCode()).toBe(200);
    expect(getJob).toHaveBeenCalledTimes(50);
  });
});

describe("GET ?jobId= single-id back-compat", () => {
  it("still returns a single job status for jobId", async () => {
    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    (getJob as jest.Mock).mockResolvedValue({ status: "succeeded", result: { ok: 1 } });

    const res = await run({ method: "GET", query: { jobId: "j1" } });

    expect(res._getStatusCode()).toBe(200);
    expect(getJob).toHaveBeenCalledWith("j1");
    const data = JSON.parse(res._getData()).data;
    expect(data.status).toBe("succeeded");
    expect(data.result).toEqual({ ok: 1 });
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("\"event\":\"poll.succeeded\",\"jobId\":\"j1\""));
    logSpy.mockRestore();
  });

  it("returns 400 when both jobId and jobIds are absent", async () => {
    const res = await run({ method: "GET", query: {} });
    expect(res._getStatusCode()).toBe(400);
    expect(getJob).not.toHaveBeenCalled();
  });
});
