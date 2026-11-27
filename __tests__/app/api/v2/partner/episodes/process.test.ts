/** @jest-environment node */
// HTTP-only cases of the partner submit route (method, token, body, the status and message of each
// outcome). The resolution, metering and queueing run on PGlite through the service.
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const authenticatePartnerToken = jest.fn();
jest.mock("@/services/partnerTokens", () => ({ authenticatePartnerToken: (...a: unknown[]) => authenticatePartnerToken(...a) }));
const queueEpisodeProcessing = jest.fn();
jest.mock("@/services/episodes", () => ({ queueEpisodeProcessing: (...a: unknown[]) => queueEpisodeProcessing(...a) }));

import { AppError } from "@/lib/errors";
import { POST } from "@/app/api/v2/partner/episodes/process/route";

const TOKEN = { id: "tok", daily_request_cap: 3 };
const BODY = { podcast: { slug: "jre" }, episode: { guid: "g1" } };
const call = (body: unknown = BODY, auth = "Bearer dlg_pt_ok") =>
  POST(
    new Request("http://localhost/api/v2/partner/episodes/process", {
      method: "POST",
      headers: { authorization: auth, "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const receipt = (status: string, outcome: string) => ({ episode_id: "e1", status, poll_url: "/api/v2/partner/episodes/e1", outcome });

beforeEach(() => {
  jest.clearAllMocks();
  authenticatePartnerToken.mockResolvedValue(TOKEN);
});

it("refuses a bad token with 401 and queues nothing", async () => {
  authenticatePartnerToken.mockRejectedValueOnce(new AppError("unauthorized", { details: { reason: "invalid" } }));
  expect((await call()).status).toBe(401);
  expect(queueEpisodeProcessing).not.toHaveBeenCalled();
});

it("400s a body naming neither podcast nor episode, or no JSON at all", async () => {
  const res = await call({ podcast: {}, episode: {} });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ success: false, data: null, error: "invalid_body", message: "Send { podcast: { id | slug | feed_url }, episode: { id | guid | slug } }." });
  expect((await call("not json")).status).toBe(400);
});

it("queues fresh work: 202, the poll URL, the token passed to the service", async () => {
  queueEpisodeProcessing.mockResolvedValueOnce(receipt("queued", "queued"));
  const res = await call();
  expect(res.status).toBe(202);
  expect(await res.json()).toEqual({
    success: true,
    data: { episode_id: "e1", status: "queued", poll_url: "/api/v2/partner/episodes/e1" },
    message: "Processing queued. Poll the poll_url for the transcript and breakdown.",
    error: null,
  });
  expect(queueEpisodeProcessing).toHaveBeenCalledWith("db", { token: TOKEN, ...BODY });
});

it("answers 202 in flight and 200 when already processed", async () => {
  queueEpisodeProcessing.mockResolvedValueOnce(receipt("processing", "in_flight"));
  const inFlight = await call();
  expect(inFlight.status).toBe(202);
  expect((await inFlight.json()).message).toBe("Episode is already being processed. Poll for results.");
  queueEpisodeProcessing.mockResolvedValueOnce(receipt("ready", "ready"));
  const ready = await call();
  expect(ready.status).toBe(200);
  expect((await ready.json()).message).toBe("Episode is already processed. Fetch the content from the poll URL.");
});

it.each([
  ["podcast_not_found", 404, "No podcast matches that id, slug or feed URL."],
  ["invalid_feed_url", 400, "podcast.feed_url must be an http(s) URL."],
  ["episode_not_found", 404, "That episode is not in the podcast's catalog or RSS feed."],
  ["daily_cap_exceeded", 429, "This token has used its 3 processing requests for the last 24 hours."],
  ["temporarily_unavailable", 503, "We could not complete that request right now. Please try again shortly."],
] as const)("maps %s to %i with its message", async (code, status, message) => {
  queueEpisodeProcessing.mockRejectedValueOnce(new AppError(code));
  const res = await call();
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual({ success: false, data: null, error: code, message });
});
