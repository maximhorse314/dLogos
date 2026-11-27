/** @jest-environment node */
// The Admin Hub's episode actions: the breakdown status never carries the worker's text; the request
// is admin-only.
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const getEpisodeProcessing = jest.fn();
const requestEpisodeBreakdown = jest.fn();
jest.mock("@/services/episodes", () => ({
  requestEpisodeBreakdown: (...a: unknown[]) => requestEpisodeBreakdown(...a),
  listRssEpisodes: jest.fn(),
}));
// The status is a hub read: the token resolves to a caller, the hub service checks the grant.
jest.mock("@/services/admin/actor", () => ({ resolveActor: async () => ({ email: "ops@dlogos.xyz", userId: "u" }) }));
jest.mock("@/services/admin", () => ({ hubEpisodeProcessing: (...a: unknown[]) => getEpisodeProcessing(...a) }));
const TOKEN = "t".repeat(40);

import { episodeBreakdownStatusAction, requestEpisodeBreakdownAction } from "../episodeActions";

const EP = "30000000-0000-4000-8000-000000000003";
let ip = 0;
beforeEach(() => {
  jest.clearAllMocks();
  requestHeaders = new Headers({ "x-forwarded-for": `40.0.0.${++ip}` });
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

it("replaces a failed job's worker text with the stable code", async () => {
  getEpisodeProcessing.mockResolvedValueOnce({
    status: "failed",
    transcript_status: "failed",
    has_breakdown: false,
    has_claims: false,
    jobs: [
      { job_type: "transcript", status: "failed", error: "Deepgram 401 at https://api.deepgram.internal/v1 key=sk_live" },
      { job_type: "breakdown", status: "done", error: null },
    ],
  });
  const result = await episodeBreakdownStatusAction(TOKEN, { episodeId: EP });
  expect(result).toMatchObject({ success: true });
  expect(JSON.stringify(result)).not.toContain("Deepgram");
  expect(result.success && result.data.jobs).toEqual([
    { job_type: "transcript", status: "failed", error: "breakdown_failed" },
    { job_type: "breakdown", status: "done", error: null },
  ]);
});

it("refuses a status read without a hub token", async () => {
  expect(await episodeBreakdownStatusAction(null, { episodeId: EP })).toMatchObject({ success: false, error: "sign_in" });
  expect(getEpisodeProcessing).not.toHaveBeenCalled();
});

it("refuses a breakdown request without an admin token, queueing nothing", async () => {
  expect(await requestEpisodeBreakdownAction(null, { episodeId: EP })).toMatchObject({ success: false, error: "sign_in" });
  expect(requestEpisodeBreakdown).not.toHaveBeenCalled();
});
