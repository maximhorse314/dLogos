import { submitGenerate, pollJob, SeedError } from "../seedClient";
// The seeding Server Actions over this test's fake backend (a fetch mock).
jest.mock("@/app/_shared/admin/seedingActions", () => require("@/components/admin/seeding/__tests__/helpers/seedingActionsOverFetch"));

const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

const ok = (data: unknown) => ({ ok: true, json: async () => ({ success: true, error: null, data }) });
const fail = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
const ctx = { podcast_id: "p1", x_handle: "@n" };

beforeEach(() => mockFetch.mockReset());

describe("submitGenerate", () => {
  it("POSTs a generate action and returns the jobId", async () => {
    mockFetch.mockResolvedValueOnce(ok({ jobId: "job-1", deduped: false }));
    const id = await submitGenerate("catalysts", ctx, "tok");
    expect(id).toBe("job-1");
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/v2/admin/seed");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ action: "generate", section_id: "catalysts", context: ctx });
  });
});

describe("pollJob", () => {
  it("resolves with the result once the job succeeds", async () => {
    mockFetch
      .mockResolvedValueOnce(ok({ status: "running" }))
      .mockResolvedValueOnce(ok({ status: "succeeded", result: { items: [1] }, stats: { tokens_in: 5, tokens_out: 7 } }));
    const poll = await pollJob("job-1", "tok", { intervalMs: 1, timeoutMs: 1000 });
    // pollJob now returns { result, stats } so token usage can ride through.
    expect(poll).toEqual({ result: { items: [1] }, stats: { tokens_in: 5, tokens_out: 7 } });
    expect(mockFetch.mock.calls[0][0]).toBe("/api/v2/admin/seed?jobId=job-1");
  });

  it("throws on timeout", async () => {
    mockFetch.mockResolvedValue(ok({ status: "running" }));
    await expect(pollJob("job-1", "tok", { intervalMs: 1, timeoutMs: 5 })).rejects.toThrow(/timed out/i);
  });
});

describe("envelope conformance", () => {
  it("postSeed throws a SeedError carrying message (user) + error (detail)", async () => {
    mockFetch.mockResolvedValueOnce(
      fail(400, { success: false, message: "Couldn't start seeding.", error: "BAD_INPUT" }),
    );
    await expect(submitGenerate("catalysts", ctx, "tok")).rejects.toMatchObject({
      message: "Couldn't start seeding.",
      detail: "BAD_INPUT",
    });
  });

  it("pollJob job-failure keeps the worker error as detail, generic user message", async () => {
    mockFetch.mockResolvedValueOnce(ok({ status: "failed", error: "boom" }));
    const err = await pollJob("job-1", "tok", { intervalMs: 1, timeoutMs: 1000 }).catch((e) => e);
    expect(err).toBeInstanceOf(SeedError);
    expect((err as SeedError).detail).toBe("boom");
    expect((err as SeedError).message).not.toBe("boom"); // user-facing, not the raw error
  });

  it("falls back to a generic message on a malformed envelope", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 500, json: async () => { throw new Error("nope"); } });
    await expect(submitGenerate("catalysts", ctx, "tok")).rejects.toMatchObject({ detail: expect.any(String) });
  });
});
