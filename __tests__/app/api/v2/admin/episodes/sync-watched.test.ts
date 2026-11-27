/** @jest-environment node */
// HTTP-only cases of the watched-shows sweep (auth paths, input, the ack-then-work shape). The
// reads and syncs run on PGlite through the service.
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const requireAdmin = jest.fn();
jest.mock("@/lib/guard/steps", () => ({ ...jest.requireActual("@/lib/guard/steps"), requireAdmin: (...a: unknown[]) => requireAdmin(...a) }));
const listVideoWatchShows = jest.fn();
const syncPodcastCatalogs = jest.fn();
jest.mock("@/services/episodes", () => ({
  listVideoWatchShows: (...a: unknown[]) => listVideoWatchShows(...a),
  syncPodcastCatalogs: (...a: unknown[]) => syncPodcastCatalogs(...a),
}));
const submitEpisodeVideoResolve = jest.fn();
jest.mock("@/services/opsRunner", () => ({ submitEpisodeVideoResolve: (...a: unknown[]) => submitEpisodeVideoResolve(...a) }));

import { AppError } from "@/lib/errors";
import { POST } from "@/app/api/v2/admin/episodes/sync-watched/route";

const SHOWS = [{ id: "pod-1", name: "Show", feed_url: "https://f", episode_auto_process: false, youtube_channel_url: null, youtube_channel_id: null }];
const call = (headers: Record<string, string>, body: unknown = {}) =>
  POST(new Request("http://localhost/api/v2/admin/episodes/sync-watched", { method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0 (test)", ...headers }, body: JSON.stringify(body) }));

const OLD_ENV = process.env;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  process.env = { ...OLD_ENV, WORKER_API_KEY: "k-secret" };
  listVideoWatchShows.mockResolvedValue(SHOWS);
  syncPodcastCatalogs.mockResolvedValue({ synced: 1, episodes: 2, failures: [] });
  submitEpisodeVideoResolve.mockResolvedValue({ jobId: "j1" });
  for (const level of ["error", "info", "log", "warn"] as const) jest.spyOn(console, level).mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => {
  process.env = OLD_ENV;
});

it("acks the scheduler's key with 202 before any sync, then syncs and hands off the video resolve", async () => {
  const res = await call({ "x-api-key": "k-secret" });
  expect(res.status).toBe(202);
  expect(await res.json()).toEqual({ success: true, data: { attempted: 1, started: true, shows: ["Show"] }, message: "Syncing 1 watched shows in the background.", error: null });
  expect(listVideoWatchShows).toHaveBeenCalledWith("db", { limit: 10 });
  expect(syncPodcastCatalogs).not.toHaveBeenCalled();
  expect(requireAdmin).not.toHaveBeenCalled();
  await Promise.all(afterQueue.map((task) => task()));
  expect(syncPodcastCatalogs).toHaveBeenCalledWith("db", { shows: SHOWS });
  expect(submitEpisodeVideoResolve).toHaveBeenCalledWith({ maxPodcasts: 10 });
});

it("skips the video resolve when asked", async () => {
  await call({ "x-api-key": "k-secret" }, { resolveVideos: false, limit: 3 });
  await Promise.all(afterQueue.map((task) => task()));
  expect(listVideoWatchShows).toHaveBeenCalledWith("db", { limit: 3 });
  expect(submitEpisodeVideoResolve).not.toHaveBeenCalled();
});

it("a failed video hand-off is logged, never thrown", async () => {
  submitEpisodeVideoResolve.mockRejectedValueOnce(new Error("ops-runner down"));
  await call({ "x-api-key": "k-secret" });
  await expect(Promise.all(afterQueue.map((task) => task()))).resolves.toBeDefined();
});

it("rejects a wrong key with 401, never falling through to an admin login", async () => {
  expect((await call({ "x-api-key": "nope" })).status).toBe(401);
  expect(requireAdmin).not.toHaveBeenCalled();
});

it("fails closed when WORKER_API_KEY is not configured", async () => {
  delete process.env.WORKER_API_KEY;
  expect((await call({ "x-api-key": "anything" })).status).toBeGreaterThanOrEqual(401);
  expect(listVideoWatchShows).not.toHaveBeenCalled();
});

it("routes a headerless request through the admin's access token", async () => {
  requireAdmin.mockRejectedValueOnce(new AppError("sign_in"));
  expect((await call({ origin: "https://podcastshaper.com" })).status).toBe(401);
  requireAdmin.mockResolvedValueOnce({ userId: "u", email: "a@dlogos.xyz" });
  expect((await call({ origin: "https://podcastshaper.com", authorization: "Bearer t" })).status).toBe(202);
});

it("400s invalid options", async () => {
  const res = await call({ "x-api-key": "k-secret" }, { limit: 500 });
  expect(res.status).toBe(400);
  expect((await res.json()).message).toBe("Those sync options aren't valid.");
});
