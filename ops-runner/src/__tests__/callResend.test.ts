import { callResend, __resetThrottleForTests, RESEND_MIN_INTERVAL_MS } from "../services/resend/callResend";

beforeEach(() => __resetThrottleForTests());

describe("callResend", () => {
  it("returns the result of a successful call", async () => {
    const res = await callResend(async () => ({ data: { id: "x" }, error: null }));
    expect(res).toEqual({ data: { id: "x" }, error: null });
  });

  it("spaces consecutive calls by at least the min interval", async () => {
    const times: number[] = [];
    const run = () => callResend(async () => { times.push(Date.now()); return { error: null }; });
    await run();
    await run();
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(RESEND_MIN_INTERVAL_MS - 20);
  });

  it("retries on a 429 result then succeeds", async () => {
    let calls = 0;
    const res = await callResend(async () => {
      calls += 1;
      return calls < 2 ? { error: { statusCode: 429, name: "rate_limit_exceeded" } } : { error: null };
    });
    expect(calls).toBe(2);
    expect(res).toEqual({ error: null });
  });
});
