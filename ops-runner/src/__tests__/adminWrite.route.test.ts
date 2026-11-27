import request from "supertest";
import express from "express";
import adminWriteRoutes from "../http/routes/adminWrite";

jest.mock("../services/jobs/backgroundJobs", () => ({ getJob: jest.fn() }));
jest.mock("../queue/jobs/adminWrite", () => ({ adminWriteJob: { submit: jest.fn() } }));
jest.mock("@/services/appConfig", () => ({
  getSeedingGuardrails: jest.fn(async () => ({
    environment: "production", adminManagementDisabled: false, opsRunnerSeedingDebug: false,
  })),
}));
import { getJob } from "../services/jobs/backgroundJobs";
import { adminWriteJob } from "../queue/jobs/adminWrite";
import { getSeedingGuardrails } from "@/services/appConfig";

function app() {
  const a = express();
  a.use(express.json());
  a.use(adminWriteRoutes);
  return a;
}

const validOp = {
  table: "topics",
  action: "insert",
  rows: [{ type: "question", title: "Why now?", creator_id: "11111111-1111-1111-1111-111111111111" }],
};

describe("POST /admin/write", () => {
  beforeEach(() => jest.clearAllMocks());

  it("400s with issues on an invalid batch (nothing submitted)", async () => {
    const res = await request(app()).post("/admin/write").send({ operations: [{ table: "secrets", action: "insert", rows: [{}] }] });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.data.issues.length).toBeGreaterThan(0);
    expect(adminWriteJob.submit).not.toHaveBeenCalled();
  });

  it("202 enqueues a valid batch", async () => {
    (adminWriteJob.submit as jest.Mock).mockResolvedValue({ jobId: "j1", deduped: false });
    const res = await request(app()).post("/admin/write").send({ operations: [validOp] });
    expect(res.status).toBe(202);
    expect(res.body.data).toEqual({ jobId: "j1", deduped: false });
  });

  it("200 when deduped", async () => {
    (adminWriteJob.submit as jest.Mock).mockResolvedValue({ jobId: "j1", deduped: true });
    const res = await request(app()).post("/admin/write").send({ operations: [validOp] });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ jobId: "j1", deduped: true });
  });

  it("200s without validating or submitting when admin management is disabled via app_configs", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValueOnce({
      environment: "testnet", adminManagementDisabled: true, opsRunnerSeedingDebug: true,
    });
    const res = await request(app()).post("/admin/write").send({ operations: [validOp] });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toBe("admin_management_disabled");
    expect(adminWriteJob.submit).not.toHaveBeenCalled();
  });
});

describe("GET /admin/writes/:id", () => {
  it("404 when missing", async () => {
    (getJob as jest.Mock).mockResolvedValue(null);
    const res = await request(app()).get("/admin/writes/x");
    expect(res.status).toBe(404);
  });

  it("returns status/result/error", async () => {
    (getJob as jest.Mock).mockResolvedValue({ status: "succeeded", result: { results: [] }, error: null });
    const res = await request(app()).get("/admin/writes/j1");
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("succeeded");
  });
});
