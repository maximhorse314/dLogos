import request from "supertest";
import express from "express";
import jobRoutes from "../http/routes/jobs";

jest.mock("../services/jobs/backgroundJobs", () => ({ getJob: jest.fn() }));
import { getJob } from "../services/jobs/backgroundJobs";

function app() {
  const a = express();
  a.use(express.json());
  a.use(jobRoutes);
  return a;
}

describe("GET /jobs/:id", () => {
  beforeEach(() => jest.clearAllMocks());

  it("404 when the job is missing", async () => {
    (getJob as jest.Mock).mockResolvedValue(null);
    const res = await request(app()).get("/jobs/nope");
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it("returns status/result/stats/error for an existing job", async () => {
    (getJob as jest.Mock).mockResolvedValue({
      id: "j1", type: "ai-generate", status: "succeeded",
      result: { items: [] }, stats: { attempts: 1 }, error: null,
    });
    const res = await request(app()).get("/jobs/j1");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({
      status: "succeeded", result: { items: [] }, stats: { attempts: 1 }, error: null,
    });
  });

  it("500 when the lookup throws", async () => {
    (getJob as jest.Mock).mockRejectedValue(new Error("db down"));
    const res = await request(app()).get("/jobs/j1");
    expect(res.status).toBe(500);
    expect(res.body.error).toContain("db down");
  });
});
