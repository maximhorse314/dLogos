import { submitGeneration, submitWrite, getJob } from "../client";

const OLD_ENV = process.env;
beforeEach(() => {
  process.env = { ...OLD_ENV, OPS_RUNNER_URL: "https://worker.test", WORKER_API_KEY: "secret" };
  global.fetch = jest.fn();
});
afterEach(() => {
  process.env = OLD_ENV;
  jest.restoreAllMocks();
});

function mockJson(status: number, body: unknown) {
  (global.fetch as jest.Mock).mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

it("submitGeneration POSTs /ai/generate with x-api-key and returns data", async () => {
  mockJson(202, { success: true, error: null, data: { jobId: "g1", deduped: false } });
  const out = await submitGeneration({
    promptKey: "nomination.why_this_matters",
    context: { podcast_id: "p1", x_handle: "@n" },
  });
  expect(out).toEqual({ jobId: "g1", deduped: false });
  const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
  expect(url).toBe("https://worker.test/ai/generate");
  expect(init.method).toBe("POST");
  expect(init.headers["x-api-key"]).toBe("secret");
  expect(JSON.parse(init.body)).toEqual({
    promptKey: "nomination.why_this_matters",
    context: { podcast_id: "p1", x_handle: "@n" },
  });
});

it("submitWrite POSTs /admin/write wrapping operations", async () => {
  mockJson(202, { success: true, error: null, data: { jobId: "w1", deduped: false } });
  const ops = [{ table: "topics", action: "insert" as const, rows: [{ title: "x" }] }];
  const out = await submitWrite(ops);
  expect(out).toEqual({ jobId: "w1", deduped: false });
  const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
  expect(url).toBe("https://worker.test/admin/write");
  expect(JSON.parse(init.body)).toEqual({ operations: ops });
});

it("getJob GETs /jobs/:id and unwraps the envelope", async () => {
  mockJson(200, {
    success: true, error: null,
    data: { status: "succeeded", result: { ok: 1 }, stats: null, error: null },
  });
  const out = await getJob("j1");
  expect(out.status).toBe("succeeded");
  const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
  expect(url).toBe("https://worker.test/jobs/j1");
  expect(init.method).toBe("GET");
  expect(init.headers["x-api-key"]).toBe("secret");
});

it("throws unavailable with the worker's reason when success:false", async () => {
  mockJson(400, { success: false, error: "bad", data: null });
  await expect(getJob("j1")).rejects.toMatchObject({ code: "unavailable", details: { reason: "bad", status: 400 } });
});

it("throws unavailable on network failure", async () => {
  (global.fetch as jest.Mock).mockRejectedValue(new Error("ECONN"));
  await expect(getJob("j1")).rejects.toMatchObject({ code: "unavailable", details: { reason: expect.stringMatching(/ops-runner request failed/) } });
});

it("fails closed when env is missing", async () => {
  delete process.env.OPS_RUNNER_URL;
  await expect(getJob("j1")).rejects.toMatchObject({ code: "unavailable", details: { reason: expect.stringMatching(/not configured/) } });
});
