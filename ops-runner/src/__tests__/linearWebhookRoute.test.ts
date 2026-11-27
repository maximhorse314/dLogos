jest.mock("../services/linear", () => ({
  getLinearClient: jest.fn(() => ({ __fakeLinear: true })),
  getProjectMilestoneById: jest.fn(),
}));
jest.mock("../services/airtable", () => ({
  getAirtableClient: jest.fn(() => ({ __fakeAirtable: true })),
  findRecords: jest.fn(),
  updateRecord: jest.fn(async () => ({ id: "rec1", fields: {} })),
}));
jest.mock("../services/linear/webhookVerify", () => ({
  isLinearWebhookConfigured: jest.fn(() => true),
  parseLinearWebhookPayload: jest.fn(),
}));

import express from "express";
import request from "supertest";
import linearWebhookRoutes from "../http/routes/linearWebhook";
import { handleLiteMilestoneCompletion } from "../http/routes/linearWebhook";
import { getProjectMilestoneById } from "../services/linear";
import { findRecords, updateRecord } from "../services/airtable";
import { isLinearWebhookConfigured, parseLinearWebhookPayload } from "../services/linear/webhookVerify";

function app() {
  const a = express();
  a.use(express.json({ verify: (req, _res, buf) => { (req as express.Request).rawBody = buf; } }));
  a.use(linearWebhookRoutes);
  return a;
}

const LITE_MILESTONE = {
  id: "m1",
  name: "Tier 1 - Lite Campaign",
  status: "done",
  project: { id: "proj1", name: "LITE CAMPAIGN: Ada Lovelace x The Analytical Show", url: "https://linear.app/dlogos/project/lite-campaign-ada-abc123" },
};

const RECORD = { id: "rec1", fields: { "Campaign Tier": "Lite", Lifecycle: "Live" } };

describe("POST /webhooks/linear", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (isLinearWebhookConfigured as jest.Mock).mockReturnValue(true);
  });

  it("503s when the webhook isn't configured", async () => {
    (isLinearWebhookConfigured as jest.Mock).mockReturnValue(false);
    const res = await request(app()).post("/webhooks/linear").send({ type: "Issue" });
    expect(res.status).toBe(503);
    expect(parseLinearWebhookPayload).not.toHaveBeenCalled();
  });

  it("400s when the signature header is missing", async () => {
    const res = await request(app()).post("/webhooks/linear").send({ type: "Issue" });
    expect(res.status).toBe(400);
    expect(parseLinearWebhookPayload).not.toHaveBeenCalled();
  });

  it("401s when signature verification throws", async () => {
    (parseLinearWebhookPayload as jest.Mock).mockImplementation(() => {
      throw new Error("invalid signature");
    });
    const res = await request(app())
      .post("/webhooks/linear")
      .set("linear-signature", "bad")
      .send({ type: "Issue" });
    expect(res.status).toBe(401);
  });

  it("200s once verified, even before the milestone-completion handling finishes", async () => {
    (parseLinearWebhookPayload as jest.Mock).mockReturnValue({ type: "Issue", action: "update", data: { id: "i1" } });
    const res = await request(app())
      .post("/webhooks/linear")
      .set("linear-signature", "good")
      .send({ type: "Issue" });
    expect(res.status).toBe(200);
  });
});

describe("handleLiteMilestoneCompletion", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getProjectMilestoneById as jest.Mock).mockResolvedValue(LITE_MILESTONE);
    (findRecords as jest.Mock).mockResolvedValue([RECORD]);
  });

  it("marks Lifecycle: Promotion Pending when the Lite milestone just completed", async () => {
    await handleLiteMilestoneCompletion({
      type: "Issue",
      action: "update",
      data: { id: "i1", completedAt: "2026-08-10T00:00:00Z", projectMilestoneId: "m1" },
    });

    expect(getProjectMilestoneById).toHaveBeenCalledWith({ __fakeLinear: true }, "m1");
    expect(findRecords).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      expect.objectContaining({
        filterByFormula: '{Linear Project URL} = "https://linear.app/dlogos/project/lite-campaign-ada-abc123"',
      }),
    );
    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: expect.any(String), recordId: "rec1", fields: { Lifecycle: "Promotion Pending" } },
    );
  });

  it("ignores non-Issue or non-update events", async () => {
    await handleLiteMilestoneCompletion({ type: "Project", action: "update", data: { id: "p1" } });
    await handleLiteMilestoneCompletion({ type: "Issue", action: "create", data: { id: "i1" } });
    expect(getProjectMilestoneById).not.toHaveBeenCalled();
  });

  it("ignores an issue event with no completedAt (not actually completed)", async () => {
    await handleLiteMilestoneCompletion({ type: "Issue", action: "update", data: { id: "i1", projectMilestoneId: "m1" } });
    expect(getProjectMilestoneById).not.toHaveBeenCalled();
  });

  it("ignores an issue with no milestone", async () => {
    await handleLiteMilestoneCompletion({ type: "Issue", action: "update", data: { id: "i1", completedAt: "2026-08-10T00:00:00Z" } });
    expect(getProjectMilestoneById).not.toHaveBeenCalled();
  });

  it("does nothing when the milestone isn't fully done yet (other issues still open)", async () => {
    (getProjectMilestoneById as jest.Mock).mockResolvedValue({ ...LITE_MILESTONE, status: "unstarted" });
    await handleLiteMilestoneCompletion({
      type: "Issue", action: "update", data: { id: "i1", completedAt: "x", projectMilestoneId: "m1" },
    });
    expect(findRecords).not.toHaveBeenCalled();
  });

  it("does nothing for a milestone that isn't the Lite one", async () => {
    (getProjectMilestoneById as jest.Mock).mockResolvedValue({ ...LITE_MILESTONE, name: "Tier 2 - Simple Campaign" });
    await handleLiteMilestoneCompletion({
      type: "Issue", action: "update", data: { id: "i1", completedAt: "x", projectMilestoneId: "m1" },
    });
    expect(findRecords).not.toHaveBeenCalled();
  });

  it("does nothing for a same-named milestone on a non-campaign project (defensive)", async () => {
    (getProjectMilestoneById as jest.Mock).mockResolvedValue({
      ...LITE_MILESTONE,
      project: { id: "proj2", name: "Some Other Growth Project", url: "https://linear.app/dlogos/project/other" },
    });
    await handleLiteMilestoneCompletion({
      type: "Issue", action: "update", data: { id: "i1", completedAt: "x", projectMilestoneId: "m1" },
    });
    expect(findRecords).not.toHaveBeenCalled();
  });

  it("logs and does nothing when no Airtable row matches the project url", async () => {
    (findRecords as jest.Mock).mockResolvedValue([]);
    await handleLiteMilestoneCompletion({
      type: "Issue", action: "update", data: { id: "i1", completedAt: "x", projectMilestoneId: "m1" },
    });
    expect(updateRecord).not.toHaveBeenCalled();
  });

  it("does not re-flip an already-promoted campaign (Campaign Tier is Simple)", async () => {
    (findRecords as jest.Mock).mockResolvedValue([{ id: "rec1", fields: { "Campaign Tier": "Simple", Lifecycle: "Live" } }]);
    await handleLiteMilestoneCompletion({
      type: "Issue", action: "update", data: { id: "i1", completedAt: "x", projectMilestoneId: "m1" },
    });
    expect(updateRecord).not.toHaveBeenCalled();
  });

  it("does not redundantly re-write an already-Promotion-Pending row", async () => {
    (findRecords as jest.Mock).mockResolvedValue([{ id: "rec1", fields: { "Campaign Tier": "Lite", Lifecycle: "Promotion Pending" } }]);
    await handleLiteMilestoneCompletion({
      type: "Issue", action: "update", data: { id: "i1", completedAt: "x", projectMilestoneId: "m1" },
    });
    expect(updateRecord).not.toHaveBeenCalled();
  });
});
