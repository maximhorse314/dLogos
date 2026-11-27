import express from "express";
import request from "supertest";
import campaignRoutes from "../http/routes/campaigns";

// Only the job is mocked (its module pulls in every integration SDK). The mode
// vocabulary lives in its own module and is deliberately NOT mocked, so this exercises
// the real enum the route validates against.
jest.mock("../queue/jobs/campaignActivate", () => ({
  campaignActivateJob: { submit: jest.fn(async () => ({ jobId: "j1", deduped: false })) },
  CAMPAIGN_ACTIVATE_TYPE: "campaign-activate",
}));
jest.mock("../queue/jobs/campaignPromote", () => ({
  campaignPromoteJob: { submit: jest.fn(async () => ({ jobId: "j2", deduped: false })) },
}));
jest.mock("../services/jobs/backgroundJobs", () => ({ findActiveJob: jest.fn(async () => null) }));
jest.mock("../log", () => ({ log: { error: jest.fn(), info: jest.fn(), warn: jest.fn() } }));
jest.mock("../services/airtable", () => ({
  getAirtableClient: jest.fn(() => ({ __fakeAirtable: true })),
  getRecord: jest.fn(async () => ({ id: "rec1", fields: {} })),
}));
jest.mock("../campaigns/hydrateCampaignVars", () => ({
  hydrateCampaignVars: jest.fn(async () => ({ campaignName: "Ada Lovelace x The Analytical Show" })),
}));
jest.mock("../campaigns/vote", () => ({
  resolveCampaignVote: jest.fn(async () => ({ podcastId: "pod1", guestProfileId: "guest1" })),
}));
jest.mock("../campaigns/promotionReviewStats", () => ({
  gatherPromotionReviewStats: jest.fn(async () => ({ verifiedVotes: 200, catalystsAgreed: 3 })),
  formatPromotionReviewMessage: jest.fn(() => "formatted message"),
}));

import { campaignActivateJob } from "../queue/jobs/campaignActivate";
import { campaignPromoteJob } from "../queue/jobs/campaignPromote";
import { findActiveJob } from "../services/jobs/backgroundJobs";
import { getRecord } from "../services/airtable";
import { hydrateCampaignVars } from "../campaigns/hydrateCampaignVars";
import { resolveCampaignVote } from "../campaigns/vote";
import { gatherPromotionReviewStats, formatPromotionReviewMessage } from "../campaigns/promotionReviewStats";
import { log } from "../log";

function app() {
  const a = express();
  a.use(express.json());
  a.use(campaignRoutes);
  return a;
}

beforeEach(() => {
  jest.clearAllMocks();
  (campaignActivateJob.submit as jest.Mock).mockResolvedValue({ jobId: "j1", deduped: false });
  (campaignPromoteJob.submit as jest.Mock).mockResolvedValue({ jobId: "j2", deduped: false });
  (findActiveJob as jest.Mock).mockResolvedValue(null);
  (getRecord as jest.Mock).mockResolvedValue({ id: "rec1", fields: {} });
  (hydrateCampaignVars as jest.Mock).mockResolvedValue({ campaignName: "Ada Lovelace x The Analytical Show" });
  (resolveCampaignVote as jest.Mock).mockResolvedValue({ podcastId: "pod1", guestProfileId: "guest1" });
  (gatherPromotionReviewStats as jest.Mock).mockResolvedValue({ verifiedVotes: 200, catalystsAgreed: 3 });
  (formatPromotionReviewMessage as jest.Mock).mockReturnValue("formatted message");
});

it("400s when recordId is missing", async () => {
  const res = await request(app()).post("/campaigns/activate").send({});
  expect(res.status).toBe(400);
  expect(res.body.success).toBe(false);
  expect(campaignActivateJob.submit).not.toHaveBeenCalled();
});

it("submits with recordId as the dedupe key, defaults the mode to full, and returns 202", async () => {
  const res = await request(app()).post("/campaigns/activate").send({ recordId: "rec1" });
  expect(res.status).toBe(202);
  expect(res.body.success).toBe(true);
  expect(res.body.data).toEqual({ jobId: "j1", deduped: false, mode: "full" });
  expect(res.body.message).toContain("full");
  expect(campaignActivateJob.submit).toHaveBeenCalledWith({ recordId: "rec1", mode: "full" }, "rec1");
});

it("returns 200 when the submit is deduped (double click)", async () => {
  (campaignActivateJob.submit as jest.Mock).mockResolvedValueOnce({ jobId: "j1", deduped: true });
  const res = await request(app()).post("/campaigns/activate").send({ recordId: "rec1" });
  expect(res.status).toBe(200);
  expect(res.body.data.deduped).toBe(true);
});

describe("mode", () => {
  it.each(["vote", "vote-and-seed", "full"] as const)("passes %s through to the job", async (mode) => {
    const res = await request(app()).post("/campaigns/activate").send({ recordId: "rec1", mode });
    expect(res.status).toBe(202);
    expect(res.body.data.mode).toBe(mode);
    expect(campaignActivateJob.submit).toHaveBeenCalledWith({ recordId: "rec1", mode }, "rec1");
  });

  // The dedupe key is the record id, so the mode still can't split one record across two
  // concurrent runs.
  it("still dedupes on the record id alone, not recordId:mode", async () => {
    await request(app()).post("/campaigns/activate").send({ recordId: "rec1", mode: "vote" });
    expect((campaignActivateJob.submit as jest.Mock).mock.calls[0][1]).toBe("rec1");
  });

  it.each([undefined, null, ""])("treats %p as absent and defaults to full", async (mode) => {
    const res = await request(app()).post("/campaigns/activate").send({ recordId: "rec1", mode });
    expect(res.status).toBe(202);
    expect(campaignActivateJob.submit).toHaveBeenCalledWith({ recordId: "rec1", mode: "full" }, "rec1");
  });

  // An unknown mode must NEVER fall through to "full": Linear/Drive each create real,
  // non-idempotent objects, so a typo'd Airtable flag quietly running the whole pipeline
  // would cost money and leave duplicates behind.
  it.each(["Vote", "seed", "vote-only", "FULL", 1, true, {}])(
    "400s on the unknown mode %p instead of running the full pipeline",
    async (mode) => {
      const res = await request(app()).post("/campaigns/activate").send({ recordId: "rec1", mode });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain("vote, vote-and-seed, full");
      expect(campaignActivateJob.submit).not.toHaveBeenCalled();
    },
  );
});

describe("a different mode already running for the same record", () => {
  it("409s rather than reporting a silent dedupe as success", async () => {
    (findActiveJob as jest.Mock).mockResolvedValueOnce({
      id: "j-active",
      status: "running",
      payload: { recordId: "rec1", mode: "vote" },
    });
    const res = await request(app()).post("/campaigns/activate").send({ recordId: "rec1", mode: "full" });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain("vote");
    expect(res.body.message).toContain("full");
    expect(campaignActivateJob.submit).not.toHaveBeenCalled();
  });

  it("lets the SAME mode through so a double-click still collapses into one run", async () => {
    (findActiveJob as jest.Mock).mockResolvedValueOnce({
      id: "j-active",
      status: "running",
      payload: { recordId: "rec1", mode: "vote" },
    });
    (campaignActivateJob.submit as jest.Mock).mockResolvedValueOnce({ jobId: "j-active", deduped: true });
    const res = await request(app()).post("/campaigns/activate").send({ recordId: "rec1", mode: "vote" });

    expect(res.status).toBe(200);
    expect(res.body.data.deduped).toBe(true);
  });

  // Jobs enqueued before modes existed have no `mode` on their payload; they were full
  // runs, so a full request must dedupe against them rather than 409.
  it("treats a legacy payload with no mode as a full run", async () => {
    (findActiveJob as jest.Mock).mockResolvedValueOnce({
      id: "j-active",
      status: "queued",
      payload: { recordId: "rec1" },
    });
    (campaignActivateJob.submit as jest.Mock).mockResolvedValueOnce({ jobId: "j-active", deduped: true });
    const res = await request(app()).post("/campaigns/activate").send({ recordId: "rec1" });
    expect(res.status).toBe(200);
  });

  it("409s when a vote run is requested against an active legacy (full) run", async () => {
    (findActiveJob as jest.Mock).mockResolvedValueOnce({
      id: "j-active",
      status: "running",
      payload: { recordId: "rec1" },
    });
    const res = await request(app()).post("/campaigns/activate").send({ recordId: "rec1", mode: "vote" });
    expect(res.status).toBe(409);
  });
});

it("500s and logs the error when submit throws, so it's visible in pm2 logs", async () => {
  (campaignActivateJob.submit as jest.Mock).mockRejectedValueOnce(new Error("queue unavailable"));
  const res = await request(app()).post("/campaigns/activate").send({ recordId: "rec1" });
  expect(res.status).toBe(500);
  expect(res.body.success).toBe(false);
  expect(res.body.error).toBe("queue unavailable");
  expect(res.body.message).toBeTruthy();
  expect(log.error).toHaveBeenCalledWith("campaign activate: submit failed", {
    recordId: "rec1",
    mode: "full",
    error: "queue unavailable",
  });
});

describe("POST /campaigns/promote", () => {
  it("400s when recordId is missing", async () => {
    const res = await request(app()).post("/campaigns/promote").send({});
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(campaignPromoteJob.submit).not.toHaveBeenCalled();
  });

  it("submits with recordId as the dedupe key and returns 202", async () => {
    const res = await request(app()).post("/campaigns/promote").send({ recordId: "rec1" });
    expect(res.status).toBe(202);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({ jobId: "j2", deduped: false });
    expect(campaignPromoteJob.submit).toHaveBeenCalledWith({ recordId: "rec1" }, "rec1");
  });

  it("returns 200 when the submit is deduped (double click)", async () => {
    (campaignPromoteJob.submit as jest.Mock).mockResolvedValueOnce({ jobId: "j2", deduped: true });
    const res = await request(app()).post("/campaigns/promote").send({ recordId: "rec1" });
    expect(res.status).toBe(200);
    expect(res.body.data.deduped).toBe(true);
  });

  it("500s and logs the error when submit throws", async () => {
    (campaignPromoteJob.submit as jest.Mock).mockRejectedValueOnce(new Error("queue unavailable"));
    const res = await request(app()).post("/campaigns/promote").send({ recordId: "rec1" });
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toBe("queue unavailable");
    expect(log.error).toHaveBeenCalledWith("campaign promote: submit failed", {
      recordId: "rec1",
      error: "queue unavailable",
    });
  });
});

describe("POST /campaigns/promotion-review", () => {
  it("400s when recordId is missing", async () => {
    const res = await request(app()).post("/campaigns/promotion-review").send({});
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(hydrateCampaignVars).not.toHaveBeenCalled();
  });

  it("hydrates vars, re-resolves the vote, gathers stats, and returns the formatted message synchronously (no job)", async () => {
    const res = await request(app()).post("/campaigns/promotion-review").send({ recordId: "rec1" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(getRecord).toHaveBeenCalledWith({ __fakeAirtable: true }, { table: expect.any(String), recordId: "rec1" });
    expect(hydrateCampaignVars).toHaveBeenCalled();
    expect(resolveCampaignVote).toHaveBeenCalled();
    expect(gatherPromotionReviewStats).toHaveBeenCalledWith("pod1", "guest1", "rec1");
    expect(formatPromotionReviewMessage).toHaveBeenCalledWith(
      expect.objectContaining({ campaignName: "Ada Lovelace x The Analytical Show" }),
      { verifiedVotes: 200, catalystsAgreed: 3 },
    );
    expect(res.body.data).toEqual({ message: "formatted message" });
  });

  it("500s and logs the error when gathering stats fails", async () => {
    (gatherPromotionReviewStats as jest.Mock).mockRejectedValueOnce(new Error("supabase down"));
    const res = await request(app()).post("/campaigns/promotion-review").send({ recordId: "rec1" });
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toBe("supabase down");
    expect(log.error).toHaveBeenCalledWith("campaign promotion-review: failed", {
      recordId: "rec1",
      error: "supabase down",
    });
  });
});
