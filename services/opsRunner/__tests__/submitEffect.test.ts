import { submitEffect } from "../client";
import { reportError } from "@/lib/errors";

jest.mock("@/lib/errors", () => ({ ...jest.requireActual("@/lib/errors"), reportError: jest.fn() }));
const report = reportError as jest.Mock;

const A = "00000000-0000-4000-8000-000000000001";
const OLD_ENV = process.env;

beforeEach(() => {
  process.env = { ...OLD_ENV, OPS_RUNNER_URL: "https://worker.test", WORKER_API_KEY: "secret" };
  delete process.env.DEMO_MODE;
  global.fetch = jest.fn();
});
afterEach(() => {
  process.env = OLD_ENV;
  jest.restoreAllMocks();
  report.mockReset();
});

const reply = (status: number, body: unknown) =>
  (global.fetch as jest.Mock).mockResolvedValue({ ok: status >= 200 && status < 300, status, json: async () => body });

it("POSTs /effects with the key and payload", async () => {
  reply(202, { success: true, error: null, data: { jobId: "e1", deduped: false } });
  await submitEffect("vote.recorded", { signatureIds: [A], source: "fan" });
  const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
  expect(url).toBe("https://worker.test/effects");
  expect(init.method).toBe("POST");
  expect(init.headers["x-api-key"]).toBe("secret");
  expect(JSON.parse(init.body)).toEqual({ key: "vote.recorded", payload: { signatureIds: [A], source: "fan" } });
});

it("never throws: a refused submit is reported", async () => {
  reply(500, { success: false, error: "boom", data: null });
  await expect(submitEffect("profile.xHandleSet", { profileId: A })).resolves.toBeUndefined();
  expect(report).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ where: "effect profile.xHandleSet: submit" }));
});

it("refuses a payload the registry refuses before any request", async () => {
  await submitEffect("vote.recorded", { signatureIds: [], source: "fan" });
  expect(global.fetch).not.toHaveBeenCalled();
  expect(report).toHaveBeenCalledTimes(1);
});

it("in demo mode sends nothing and reports nothing", async () => {
  process.env.DEMO_MODE = "1";
  await submitEffect("vote.recorded", { signatureIds: [A], source: "fan" });
  expect(global.fetch).not.toHaveBeenCalled();
  expect(report).not.toHaveBeenCalled();
});
