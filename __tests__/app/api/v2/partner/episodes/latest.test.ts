/** @jest-environment node */
// HTTP-only cases of the partner discovery route. Its read runs on PGlite through the service.
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const authenticatePartnerToken = jest.fn();
jest.mock("@/services/partnerTokens", () => ({ authenticatePartnerToken: (...a: unknown[]) => authenticatePartnerToken(...a) }));
const listLatestEpisodes = jest.fn();
jest.mock("@/services/episodes", () => ({ listLatestEpisodes: (...a: unknown[]) => listLatestEpisodes(...a) }));

import { AppError } from "@/lib/errors";
import { GET } from "@/app/api/v2/partner/episodes/latest/route";

const call = (query = "") => GET(new Request(`http://localhost/api/v2/partner/episodes/latest${query}`, { headers: { authorization: "Bearer dlg_pt_ok" } }));

beforeEach(() => {
  jest.clearAllMocks();
  authenticatePartnerToken.mockResolvedValue({ id: "tok", daily_request_cap: 5 });
});

it("lists the episodes with their count and window", async () => {
  listLatestEpisodes.mockResolvedValueOnce({ episodes: [{ id: "e1" }], since: "2026-10-01T00:00:00.000Z" });
  const res = await call("?limit=5&include_unresolved=1");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ success: true, data: { episodes: [{ id: "e1" }], count: 1 }, message: "1 episode since 2026-10-01T00:00:00.000Z.", error: null });
  expect(listLatestEpisodes).toHaveBeenCalledWith("db", { since: undefined, limit: 5, includeUnresolved: true });
});

it("defaults to resolved episodes only, 50 of them", async () => {
  listLatestEpisodes.mockResolvedValueOnce({ episodes: [], since: "x" });
  await call();
  expect(listLatestEpisodes).toHaveBeenCalledWith("db", { since: undefined, limit: 50, includeUnresolved: false });
});

it("rejects a malformed since rather than silently widening the window", async () => {
  const res = await call("?since=yesterday");
  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ error: "invalid_query", message: "Those query options aren't valid." });
  expect(listLatestEpisodes).not.toHaveBeenCalled();
});

it("a failed read is episodes_read_failed", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  listLatestEpisodes.mockRejectedValueOnce(new Error("timeout"));
  const res = await call();
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({ success: false, data: null, error: "episodes_read_failed", message: "Couldn't load the latest episodes. Please try again." });
});

it("refuses a bad token with 401", async () => {
  authenticatePartnerToken.mockRejectedValueOnce(new AppError("unauthorized", { details: { reason: "invalid" } }));
  expect((await call()).status).toBe(401);
});
