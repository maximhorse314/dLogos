/** @jest-environment node */
// HTTP-only cases of the partner poll route (method, token, input, status mapping). Its reads run
// on PGlite through the service (services/__tests__/pglite/episodes.pglite.ts).
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const authenticatePartnerToken = jest.fn();
jest.mock("@/services/partnerTokens", () => ({ authenticatePartnerToken: (...a: unknown[]) => authenticatePartnerToken(...a) }));
const getPartnerEpisode = jest.fn();
jest.mock("@/services/episodes", () => ({ getPartnerEpisode: (...a: unknown[]) => getPartnerEpisode(...a) }));

import { AppError } from "@/lib/errors";
import { GET, OPTIONS, POST } from "@/app/api/v2/partner/episodes/[id]/route";

const ID = "00000000-0000-4000-8000-000000000801";
const call = (id: string, query = "", auth = "Bearer dlg_pt_ok") =>
  GET(new Request(`http://localhost/api/v2/partner/episodes/${id}${query}`, { headers: { authorization: auth, "user-agent": "curl/8" } }), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  authenticatePartnerToken.mockResolvedValue({ id: "tok", daily_request_cap: 5 });
});
afterEach(() => jest.restoreAllMocks());

it("answers a preflight with an empty 204, and another method with the API's JSON 405", async () => {
  expect(OPTIONS().status).toBe(204);
  const res = POST();
  expect(res.status).toBe(405);
  expect(await res.json()).toEqual({ success: false, data: null, error: "method_not_allowed", message: "Method not allowed." });
});

it("refuses a missing or bad token with 401 before reading anything", async () => {
  authenticatePartnerToken.mockRejectedValueOnce(new AppError("unauthorized", { details: { reason: "missing" } }));
  const res = await call(ID, "", "");
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ success: false, data: null, error: "unauthorized", message: "Missing bearer token." });
  authenticatePartnerToken.mockRejectedValueOnce(new AppError("unauthorized", { details: { reason: "invalid" } }));
  expect((await (await call(ID)).json()).message).toBe("Invalid or revoked token.");
  expect(getPartnerEpisode).not.toHaveBeenCalled();
});

it("400s a bad id or transcript_page", async () => {
  const res = await call("not-a-uuid");
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ success: false, data: null, error: "invalid_query", message: "Invalid episode id or transcript_page." });
  expect((await call(ID, "?transcript_page=999")).status).toBe(400);
});

it("404s an unknown episode", async () => {
  getPartnerEpisode.mockRejectedValueOnce(new AppError("episode_not_found"));
  const res = await call(ID);
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ success: false, data: null, error: "episode_not_found", message: "Unknown episode id." });
});

it("returns the poll payload with the status's message, passing the transcript page", async () => {
  getPartnerEpisode.mockResolvedValueOnce({ episode_id: ID, status: "processing" });
  const res = await call(ID, "?transcript_page=2");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ success: true, data: { episode_id: ID, status: "processing" }, message: "Still processing. Poll again shortly.", error: null });
  expect(getPartnerEpisode).toHaveBeenCalledWith("db", { episodeId: ID, transcriptPage: 2 });
});

it("answers an unexpected failure with the API's internal_error, never its detail", async () => {
  getPartnerEpisode.mockRejectedValueOnce(new Error("relation episodes timeout at 10.0.0.1"));
  const res = await call(ID);
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({ success: false, data: null, error: "internal_error", message: "Something went wrong. Please try again." });
});

it("a failed token lookup is token_lookup_failed", async () => {
  authenticatePartnerToken.mockRejectedValueOnce(new Error("pooler down"));
  const res = await call(ID);
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({ success: false, data: null, error: "token_lookup_failed", message: "Something went wrong. Please try again." });
});
