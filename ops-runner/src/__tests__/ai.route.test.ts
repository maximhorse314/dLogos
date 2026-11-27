import request from "supertest";
import express from "express";
import aiRoutes from "../http/routes/ai";

jest.mock("../services/jobs/backgroundJobs", () => ({ getJob: jest.fn() }));
jest.mock("../queue/jobs/aiGenerate", () => ({ aiGenerateJob: { submit: jest.fn() } }));
jest.mock("@/services/appConfig", () => ({
  getSeedingGuardrails: jest.fn(async () => ({
    environment: "production", adminManagementDisabled: false, opsRunnerSeedingDebug: false,
  })),
}));
import { getJob } from "../services/jobs/backgroundJobs";
import { aiGenerateJob } from "../queue/jobs/aiGenerate";
import { getSeedingGuardrails } from "@/services/appConfig";

function app() {
  const a = express();
  a.use(express.json());
  a.use(aiRoutes);
  return a;
}

describe("POST /ai/generate", () => {
  beforeEach(() => jest.clearAllMocks());

  it("400s on an unknown prompt key", async () => {
    const res = await request(app()).post("/ai/generate").send({ promptKey: "nope", context: {} });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect((aiGenerateJob.submit as jest.Mock)).not.toHaveBeenCalled();
  });

  it("enqueues a new job and returns jobId + deduped:false", async () => {
    (aiGenerateJob.submit as jest.Mock).mockResolvedValue({ jobId: "j1", deduped: false });
    const res = await request(app())
      .post("/ai/generate")
      .send({ promptKey: "nomination.why_this_matters", context: { podcast_id: "pod1", x_handle: "@guest" } });
    expect(res.status).toBe(202);
    expect(res.body.data).toEqual({ jobId: "j1", deduped: false });
  });

  it("returns existing job (200, deduped:true) and does NOT re-enqueue", async () => {
    (aiGenerateJob.submit as jest.Mock).mockResolvedValue({ jobId: "j1", deduped: true });
    const res = await request(app())
      .post("/ai/generate")
      .send({ promptKey: "nomination.why_this_matters", context: { podcast_id: "pod1", x_handle: "@guest" } });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ jobId: "j1", deduped: true });
    expect(aiGenerateJob.submit as jest.Mock).toHaveBeenCalled();
  });

  it("forwards an explicit debug flag unchanged, without even consulting app_configs", async () => {
    (aiGenerateJob.submit as jest.Mock).mockResolvedValue({ jobId: "j1", deduped: false });
    await request(app())
      .post("/ai/generate")
      .send({ promptKey: "nomination.why_this_matters", context: { podcast_id: "pod1", x_handle: "@guest" }, debug: true });
    const body = (aiGenerateJob.submit as jest.Mock).mock.calls[0][0];
    expect(body.debug).toBe(true);
    expect(getSeedingGuardrails).not.toHaveBeenCalled();
  });

  it("fills in debug from app_configs when the caller didn't set it (non-prod default)", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValueOnce({
      environment: "testnet", adminManagementDisabled: false, opsRunnerSeedingDebug: true,
    });
    (aiGenerateJob.submit as jest.Mock).mockResolvedValue({ jobId: "j1", deduped: false });
    await request(app())
      .post("/ai/generate")
      .send({ promptKey: "nomination.why_this_matters", context: { podcast_id: "pod1", x_handle: "@guest" } });
    const body = (aiGenerateJob.submit as jest.Mock).mock.calls[0][0];
    expect(body.debug).toBe(true);
  });
});

describe("POST /ai/generate/batch", () => {
  beforeEach(() => jest.clearAllMocks());

  it("400s if any item has an unknown prompt key (and enqueues nothing)", async () => {
    const res = await request(app())
      .post("/ai/generate/batch")
      .send({ items: [
        { promptKey: "nomination.why_this_matters", context: { podcast_id: "pod1", x_handle: "@guest" } },
        { promptKey: "nope", context: {} },
      ] });
    expect(res.status).toBe(400);
    expect((aiGenerateJob.submit as jest.Mock)).not.toHaveBeenCalled();
  });

  it("accepts all valid items and returns jobs array", async () => {
    (aiGenerateJob.submit as jest.Mock)
      .mockResolvedValueOnce({ jobId: "j1", deduped: false })
      .mockResolvedValueOnce({ jobId: "j2", deduped: true });
    const res = await request(app())
      .post("/ai/generate/batch")
      .send({ items: [
        { promptKey: "nomination.why_this_matters", context: { podcast_id: "pod1", x_handle: "@guest" } },
        { promptKey: "nomination.topics_questions", context: { podcast_id: "pod1", x_handle: "@guest" } },
      ] });
    expect(res.status).toBe(202);
    expect(res.body.data.jobs).toEqual([
      { jobId: "j1", deduped: false },
      { jobId: "j2", deduped: true },
    ]);
  });
});

describe("GET /ai/generations/:id", () => {
  it("404s when the job is missing", async () => {
    (getJob as jest.Mock).mockResolvedValue(null);
    const res = await request(app()).get("/ai/generations/x");
    expect(res.status).toBe(404);
  });

  it("returns status/result/stats/error", async () => {
    (getJob as jest.Mock).mockResolvedValue({
      status: "succeeded", result: { a: 1 }, stats: { attempts: 1 }, error: null,
    });
    const res = await request(app()).get("/ai/generations/j1");
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("succeeded");
    expect(res.body.data.result).toEqual({ a: 1 });
  });
});
