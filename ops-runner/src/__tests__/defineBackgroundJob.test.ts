jest.mock("../queue/InMemoryQueue", () => ({
  InMemoryQueue: jest.fn().mockImplementation((opts) => ({
    name: opts.name,
    handler: opts.handler,
    enqueue: jest.fn(),
  })),
}));
jest.mock("../queue/registry", () => ({ register: jest.fn() }));
jest.mock("../services/jobs/backgroundJobs", () => ({
  enqueueJob: jest.fn(),
  markRunning: jest.fn(),
  markSucceeded: jest.fn(),
  markFailed: jest.fn(),
}));
jest.mock("../log", () => ({ log: { error: jest.fn(), info: jest.fn(), warn: jest.fn() } }));

import { defineBackgroundJob } from "../queue/defineBackgroundJob";
import { InMemoryQueue } from "../queue/InMemoryQueue";
import { register } from "../queue/registry";
import { enqueueJob, markRunning, markSucceeded, markFailed } from "../services/jobs/backgroundJobs";
import { log } from "../log";

function lastQueue() {
  const results = (InMemoryQueue as unknown as jest.Mock).mock.results;
  return results[results.length - 1].value as { handler: (p: any) => Promise<void>; enqueue: jest.Mock };
}

describe("defineBackgroundJob", () => {
  beforeEach(() => jest.clearAllMocks());

  it("registers the job type and creates a queue named after it", () => {
    defineBackgroundJob({ type: "demo", work: async () => ({ result: 1 }) });
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ type: "demo" }));
    expect(InMemoryQueue).toHaveBeenCalledWith(expect.objectContaining({ name: "demo" }));
  });

  it("handler marks running then succeeded with result+stats", async () => {
    defineBackgroundJob({ type: "demo", work: async () => ({ result: { a: 1 }, stats: { n: 2 } }) });
    await lastQueue().handler({ jobId: "j1" });
    expect(markRunning).toHaveBeenCalledWith("j1");
    expect(markSucceeded).toHaveBeenCalledWith("j1", { a: 1 }, { n: 2 });
    expect(markFailed).not.toHaveBeenCalled();
  });

  it("handler marks failed (with result) when work returns an error, and logs it so it's visible in pm2 logs", async () => {
    defineBackgroundJob({ type: "demo", work: async () => ({ error: "bad", result: "RAW" }) });
    await lastQueue().handler({ jobId: "j1" });
    expect(markFailed).toHaveBeenCalledWith("j1", "bad", "RAW");
    expect(markSucceeded).not.toHaveBeenCalled();
    expect(log.error).toHaveBeenCalledWith("background job failed", { type: "demo", jobId: "j1", error: "bad" });
  });

  it("handler marks failed when work throws unexpectedly, and logs it so it's visible in pm2 logs", async () => {
    defineBackgroundJob({ type: "demo", work: async () => { throw new Error("boom"); } });
    await lastQueue().handler({ jobId: "j1" });
    expect(markFailed).toHaveBeenCalledWith("j1", "boom");
    expect(log.error).toHaveBeenCalledWith("background job threw", { type: "demo", jobId: "j1", error: "boom" });
  });

  // A transient DB blip on the FIRST status write (markRunning) must not strand
  // the row at 'queued' forever: the handler still drives it to a terminal state
  // so a polling client never hangs. (markRunning was previously outside the try.)
  it("handler marks failed when markRunning itself throws", async () => {
    (markRunning as jest.Mock).mockRejectedValueOnce(new Error("db blip on start"));
    defineBackgroundJob({ type: "demo", work: async () => ({ result: 1 }) });
    await lastQueue().handler({ jobId: "j1" });
    expect(markFailed).toHaveBeenCalledWith("j1", "db blip on start");
    expect(markSucceeded).not.toHaveBeenCalled();
  });

  // If the terminal markFailed write itself fails (e.g. DB outage), the handler
  // must NOT reject (which InMemoryQueue would only silently log) — it resolves,
  // leaving the row for the boot reaper, and surfaces the failure to the logger.
  it("handler does not reject when the terminal markFailed also fails", async () => {
    (markRunning as jest.Mock).mockRejectedValueOnce(new Error("start fail"));
    (markFailed as jest.Mock).mockRejectedValueOnce(new Error("terminal fail"));
    defineBackgroundJob({ type: "demo", work: async () => ({ result: 1 }) });
    await expect(lastQueue().handler({ jobId: "j1" })).resolves.toBeUndefined();
  });

  it("submit enqueues a new job and returns identity", async () => {
    (enqueueJob as jest.Mock).mockResolvedValue({ job: { id: "j1" }, deduped: false });
    const job = defineBackgroundJob<{ a: number }, { jobId: string; a: number }>({ type: "demo", work: async () => ({ result: 1 }) });
    const out = await job.submit({ a: 5 }, "key");
    expect(out).toEqual({ jobId: "j1", deduped: false });
    expect(lastQueue().enqueue).toHaveBeenCalledWith("j1", { jobId: "j1", a: 5 });
  });

  it("submit does not re-enqueue a deduped job", async () => {
    (enqueueJob as jest.Mock).mockResolvedValue({ job: { id: "j1" }, deduped: true });
    const job = defineBackgroundJob<{ a: number }, { jobId: string; a: number }>({ type: "demo", work: async () => ({ result: 1 }) });
    const out = await job.submit({ a: 5 }, "key");
    expect(out).toEqual({ jobId: "j1", deduped: true });
    expect(lastQueue().enqueue).not.toHaveBeenCalled();
  });
});
