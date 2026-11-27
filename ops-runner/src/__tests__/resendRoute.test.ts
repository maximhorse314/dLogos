import express from "express";
import request from "supertest";
import resendRoutes from "../http/routes/resend";

jest.mock("../services/resend", () => ({ isResendSyncEnabled: jest.fn() }));
jest.mock("../queue/jobs/resendSupporterEvent", () => ({
  resendSupporterEventJob: { submit: jest.fn(async () => ({ jobId: "j1", deduped: false })) },
  RESEND_SUPPORTER_EVENT_TYPE: "resend-supporter-event",
}));

import { isResendSyncEnabled } from "../services/resend";
import { resendSupporterEventJob } from "../queue/jobs/resendSupporterEvent";

function app() {
  const a = express();
  a.use(express.json());
  a.use(resendRoutes);
  return a;
}
const body = { eventKey: "campaign.voted", sourceId: "sig-1", payload: { email: "a@b.com", occurredAt: "t", guest: { slug: "g", name: "G" }, podcast: { slug: "p", name: "P" } } };

it("400s on a missing field", async () => {
  (isResendSyncEnabled as jest.Mock).mockReturnValue(true);
  const res = await request(app()).post("/resend/supporter-event").send({ eventKey: "x" });
  expect(res.status).toBe(400);
  expect(res.body.success).toBe(false);
});

it("short-circuits (no job) when sync is disabled", async () => {
  (isResendSyncEnabled as jest.Mock).mockReturnValue(false);
  const res = await request(app()).post("/resend/supporter-event").send(body);
  expect(res.status).toBe(200);
  expect(res.body.data).toEqual({ skipped: true });
  expect(resendSupporterEventJob.submit).not.toHaveBeenCalled();
});

it("submits with sourceId as the dedupe key when enabled", async () => {
  (isResendSyncEnabled as jest.Mock).mockReturnValue(true);
  const res = await request(app()).post("/resend/supporter-event").send(body);
  expect(res.status).toBe(202);
  expect(resendSupporterEventJob.submit).toHaveBeenCalledWith(
    { eventKey: "campaign.voted", sourceId: "sig-1", payload: body.payload },
    "sig-1"
  );
});

it("accepts a payload without guest/podcast (context-less event)", async () => {
  (isResendSyncEnabled as jest.Mock).mockReturnValue(true);
  const contextlessBody = {
    eventKey: "topic.suggested",
    sourceId: "topic-1",
    payload: { email: "q@b.com", occurredAt: "2026-06-25T00:00:00.000Z" },
  };
  const res = await request(app()).post("/resend/supporter-event").send(contextlessBody);
  expect(res.status).toBe(202);
  expect(resendSupporterEventJob.submit).toHaveBeenCalledWith(
    { eventKey: "topic.suggested", sourceId: "topic-1", payload: contextlessBody.payload },
    "topic-1"
  );
});
