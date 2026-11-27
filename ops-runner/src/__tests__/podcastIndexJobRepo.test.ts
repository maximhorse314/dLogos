// ops-runner/src/__tests__/podcastIndexJobRepo.test.ts
// The repo is a thin door to services/podcastIndex (its SQL is tested on PGlite:
// services/__tests__/pglite/podcastIndexQueue.pglite.ts); here only the mapping.
jest.mock("@/services/podcastIndex", () => ({
  claimEpisodeJob: jest.fn(),
  completeEpisodeJob: jest.fn(),
  failEpisodeJob: jest.fn(),
  postponeEpisodeJob: jest.fn(),
  queueIndexJob: jest.fn(),
  readEpisodeJobPayload: jest.fn(),
  reapStuckEpisodeJobs: jest.fn(),
  retryEpisodeJob: jest.fn(),
}));
import * as svc from "@/services/podcastIndex";
import { JobFailure, failureText } from "../podcastIndex/jobs/failure";
import { MAX_ATTEMPTS, nextUtcMidnight, retryAt } from "../podcastIndex/jobs/backoff";
import { createJobRepo, type EpisodeJobRow } from "../podcastIndex/jobs/repo";

const NOW = new Date("2026-10-13T10:00:00Z");
const job: EpisodeJobRow = { id: "j1", episode_id: "e1", job_type: "transcript", attempts: 2, priority: 100, payload: null, created_at: "2026-10-13T09:00:00Z" };
const mocked = svc as jest.Mocked<typeof svc>;
const input = (fn: { mock: { calls: unknown[][] } }) => fn.mock.calls[0][1];

beforeEach(() => jest.clearAllMocks());

describe("backoff", () => {
  it("waits 2^attempts minutes", () => {
    expect(retryAt(1, NOW).toISOString()).toBe("2026-10-13T10:02:00.000Z");
    expect(retryAt(2, NOW).toISOString()).toBe("2026-10-13T10:04:00.000Z");
    expect(MAX_ATTEMPTS).toBe(3);
  });

  it("next UTC midnight is tomorrow at 00:00Z, even at 23:59", () => {
    expect(nextUtcMidnight(new Date("2026-10-13T23:59:00Z")).toISOString()).toBe("2026-10-14T00:00:00.000Z");
    expect(nextUtcMidnight(new Date("2026-10-31T10:00:00Z")).toISOString()).toBe("2026-11-01T00:00:00.000Z");
  });
});

describe("failureText", () => {
  it("keeps the code and caps the length", () => {
    expect(failureText(new JobFailure("vendor_failed", "deepgram HTTP 503"))).toBe("vendor_failed: deepgram HTTP 503");
    expect(failureText(new Error("x".repeat(1000))).length).toBeLessThanOrEqual(300);
  });
});

describe("createJobRepo", () => {
  it("claims through the service and returns its row or null", async () => {
    mocked.claimEpisodeJob.mockResolvedValueOnce(job).mockResolvedValueOnce(null);
    const repo = createJobRepo();
    expect(await repo.claim(["transcript"])).toEqual(job);
    expect(input(mocked.claimEpisodeJob)).toEqual({ types: ["transcript"] });
    expect(await repo.claim(["transcript"])).toBeNull();
  });

  it("settles a job by its id", async () => {
    const repo = createJobRepo();
    const at = retryAt(2, NOW);
    await repo.retry(job, "vendor_failed: x", at);
    await repo.fail(job, "no_audio: none");
    await repo.complete(job);
    await repo.postpone(job, nextUtcMidnight(NOW), "budget_exhausted");
    expect(input(mocked.retryEpisodeJob)).toEqual({ jobId: "j1", error: "vendor_failed: x", at });
    expect(input(mocked.failEpisodeJob)).toEqual({ jobId: "j1", error: "no_audio: none" });
    expect(input(mocked.completeEpisodeJob)).toEqual({ jobId: "j1" });
    expect(input(mocked.postponeEpisodeJob)).toEqual({ jobId: "j1", at: new Date("2026-10-14T00:00:00Z"), reason: "budget_exhausted", claimedLane: "on_demand" });
  });

  it("reaps only its own job types", async () => {
    mocked.reapStuckEpisodeJobs.mockResolvedValueOnce(2);
    expect(await createJobRepo().reapStuck(["transcript"], 30)).toBe(2);
    expect(input(mocked.reapStuckEpisodeJobs)).toEqual({ types: ["transcript"], olderThanMinutes: 30 });
  });

  it("a service failure reaches the runner as a throw", async () => {
    mocked.claimEpisodeJob.mockRejectedValueOnce(new Error("connection refused"));
    await expect(createJobRepo().claim(["transcript"])).rejects.toBeTruthy();
  });
});
