// ops-runner/src/__tests__/podcastIndexJobRunner.test.ts
import { JobFailure } from "../podcastIndex/jobs/failure";
import type { EpisodeJobRow, JobRepo } from "../podcastIndex/jobs/repo";
import { settleJob, startJobRunner, type JobHandler } from "../podcastIndex/jobs/runner";
import { indexSettings } from "./helpers/indexSettings";

const NOW = new Date("2026-10-13T10:00:00Z");
const now = () => NOW;
const mkJob = (id: string, attempts = 1): EpisodeJobRow => ({ id, episode_id: `e-${id}`, job_type: "transcript", attempts, priority: 100, payload: null, created_at: "2026-10-13T09:00:00Z" });

function fakeRepo(queue: EpisodeJobRow[] = []) {
  const events: string[] = [];
  const repo: JobRepo = {
    claim: jest.fn(async () => queue.shift() ?? null),
    complete: jest.fn(async (j) => void events.push(`complete:${j.id}`)),
    retry: jest.fn(async (j, _e, at) => void events.push(`retry:${j.id}:${at.toISOString()}`)),
    fail: jest.fn(async (j, e) => void events.push(`fail:${j.id}:${e}`)),
    postpone: jest.fn(async (j, _at, reason) => void events.push(`postpone:${j.id}:${reason}`)),
    reapStuck: jest.fn(async () => 0),
  };
  return { repo, events };
}

const handler = (run: JobHandler["run"], extra: Partial<JobHandler> = {}): JobHandler => ({
  type: "transcript",
  slots: (s) => (s.transcription?.enabled ? s.transcription.concurrency : 0),
  run,
  ...extra,
});

const signal = () => new AbortController().signal;

describe("settleJob", () => {
  it("completes a done job and postpones a postponed one", async () => {
    const { repo, events } = fakeRepo();
    await settleJob(repo, handler(async () => ({ kind: "done" })), mkJob("a"), signal(), now);
    await settleJob(repo, handler(async () => ({ kind: "postpone", until: NOW, reason: "budget_exhausted" })), mkJob("b"), signal(), now);
    expect(events).toEqual(["complete:a", "postpone:b:budget_exhausted"]);
  });

  it("retries with backoff until the last attempt, then fails and calls onFinalFailure", async () => {
    const { repo, events } = fakeRepo();
    const onFinalFailure = jest.fn(async () => undefined);
    const h = handler(async () => { throw new JobFailure("vendor_failed", "deepgram HTTP 503"); }, { onFinalFailure });
    await settleJob(repo, h, mkJob("a", 1), signal(), now);
    await settleJob(repo, h, mkJob("b", 3), signal(), now);
    expect(events).toEqual(["retry:a:2026-10-13T10:02:00.000Z", "fail:b:vendor_failed: deepgram HTTP 503"]);
    expect(onFinalFailure).toHaveBeenCalledTimes(1);
  });

  it("fails a permanent failure on its first attempt", async () => {
    const { repo, events } = fakeRepo();
    await settleJob(repo, handler(async () => { throw new JobFailure("no_audio", "none", true); }), mkJob("a", 1), signal(), now);
    expect(events).toEqual(["fail:a:no_audio: none"]);
  });

  it("an aborted job goes back to the queue without spending its attempt", async () => {
    const { repo, events } = fakeRepo();
    const c = new AbortController();
    c.abort();
    await settleJob(repo, handler(async () => { throw new Error("aborted"); }), mkJob("a", 1), c.signal, now);
    expect(events).toEqual(["postpone:a:shutdown"]);
  });
});

describe("startJobRunner", () => {
  it("claims up to the handler's slots and re-queues in-flight jobs on stop", async () => {
    const { repo, events } = fakeRepo([mkJob("a"), mkJob("b"), mkJob("c")]);
    const hang = handler((_job, s) => new Promise((_, reject) => s.addEventListener("abort", () => reject(new Error("aborted")))));
    const runner = startJobRunner({ repo, handlers: [hang], getSettings: async () => indexSettings({ concurrency: 2 }), now, tickMs: 5 });
    await new Promise((r) => setTimeout(r, 50));
    expect(runner.inFlight()).toBe(2);
    expect(repo.claim).toHaveBeenCalledTimes(2);
    await runner.stop(10);
    expect(events.sort()).toEqual(["postpone:a:shutdown", "postpone:b:shutdown"]);
  });

  it("claims nothing while transcription is off", async () => {
    const { repo } = fakeRepo([mkJob("a")]);
    const runner = startJobRunner({
      repo,
      handlers: [handler(async () => ({ kind: "done" }))],
      getSettings: async () => ({ ...indexSettings(), transcription: undefined }),
      now,
      tickMs: 5,
    });
    await new Promise((r) => setTimeout(r, 30));
    await runner.stop(10);
    expect(repo.claim).not.toHaveBeenCalled();
  });
});
