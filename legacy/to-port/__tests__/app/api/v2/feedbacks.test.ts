/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

jest.mock("@/utils/apiSecurity", () => ({ withApiSecurity: jest.fn(() => Promise.resolve({ success: true })) }));
jest.mock("@/services/backendAuthService", () => ({ createBackendSupabaseClient: jest.fn(() => "anon-client") }));
const store = jest.fn();
jest.mock("@/services/feedback", () => ({ storeFeedbackViaSupabase: (...a: unknown[]) => store(...a) }));

import * as handlerRoute from "@/app/api/v2/feedbacks/route";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);
const fetchMock = jest.fn();
const ENV = { ...process.env };

async function post() {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "POST", body: { rating: 4, comment: "Nice" } });
  await handler(req, res);
  return { status: res._getStatusCode(), body: JSON.parse(res._getData()) };
}

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
  process.env = { ...ENV, SLACK_FEEDBACK_WEBHOOK: "https://hooks.slack.test/x" };
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterAll(() => {
  process.env = ENV;
});

describe("POST /api/v2/feedbacks", () => {
  it("stores the row through services/feedback and posts to Slack", async () => {
    store.mockResolvedValueOnce({ status: 201, body: { success: true, data: { id: "f1" } } });
    fetchMock.mockResolvedValueOnce({ ok: true });
    const { status, body } = await post();
    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, message: "Thanks for your feedback!" });
    expect(store).toHaveBeenCalledWith("anon-client", expect.objectContaining({ rating: 4, comment: "Nice", profileId: null }));
  });

  it("succeeds when only Slack took it", async () => {
    store.mockResolvedValueOnce({ status: 500, body: { success: false, error: "feedback_insert_failed" } });
    fetchMock.mockResolvedValueOnce({ ok: true });
    expect((await post()).status).toBe(200);
  });

  it("succeeds when only the table took it", async () => {
    store.mockResolvedValueOnce({ status: 201, body: { success: true, data: { id: "f1" } } });
    fetchMock.mockRejectedValue(new Error("network"));
    expect((await post()).status).toBe(200);
  });

  it("fails with a message when neither took it (no silent failure)", async () => {
    store.mockResolvedValueOnce({ status: 500, body: { success: false, error: "feedback_insert_failed" } });
    fetchMock.mockRejectedValue(new Error("network"));
    const { status, body } = await post();
    expect(status).toBe(500);
    expect(body).toMatchObject({ success: false, error: "feedback_not_stored", message: "We couldn't send your feedback. Please try again." });
  });

  it("fails when the row failed and Slack is not configured", async () => {
    delete process.env.SLACK_FEEDBACK_WEBHOOK;
    delete process.env.NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK;
    store.mockResolvedValueOnce({ status: 500, body: { success: false, error: "feedback_insert_failed" } });
    expect((await post()).status).toBe(500);
  });
});
