import { probeDelays, probeShareImage, waitForShareImage, PROBE_TOTAL_CAP_MS } from "../probe";

describe("the polling schedule", () => {
  it("starts 2 s after the call and doubles while the total stays within the cap", () => {
    expect(probeDelays()).toEqual([2_000, 4_000, 8_000, 16_000, 32_000]);
    expect(probeDelays().reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(PROBE_TOTAL_CAP_MS);
    expect(probeDelays(10_000)).toEqual([2_000, 4_000]);
    expect(probeDelays(1_000)).toEqual([]);
  });
});

describe("waitForShareImage", () => {
  const url = "https://x.supabase.co/storage/v1/object/public/seo-images/share/a.jpg";
  let fetchMock: jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterEach(() => jest.useRealTimers());

  async function flush(ms: number) {
    await jest.advanceTimersByTimeAsync(ms);
  }

  it("probes on the backoff schedule with a fresh ?probe= each time and stops on the first ok", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400 }).mockResolvedValueOnce({ ok: true, status: 200 });
    const done = waitForShareImage(url);
    await flush(1_999);
    expect(fetchMock).not.toHaveBeenCalled();
    await flush(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await flush(4_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await expect(done).resolves.toBe(true);
    const [first, second] = fetchMock.mock.calls.map((c) => c[0] as string);
    expect(first).toMatch(/\?probe=[a-z0-9]+-1$/);
    expect(second).toMatch(/\?probe=[a-z0-9]+-2$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "HEAD", cache: "no-store" });
    await flush(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up at the cap", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400 });
    const done = waitForShareImage(url, { totalCapMs: 6_000 });
    await flush(6_000);
    await expect(done).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops at once when the caller aborts (unmount)", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400 });
    const controller = new AbortController();
    const done = waitForShareImage(url, { signal: controller.signal });
    await flush(2_000);
    controller.abort();
    await expect(done).resolves.toBe(false);
    await flush(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("probeShareImage", () => {
  it("reads storage's answers: 200 exists, 400 NoSuchKey missing, 5xx/429/network unknown", async () => {
    const answer = (r: unknown) => (global.fetch = jest.fn().mockImplementation(() => (r instanceof Error ? Promise.reject(r) : Promise.resolve(r))) as never);
    answer({ ok: true, status: 200 });
    await expect(probeShareImage("u")).resolves.toBe("exists");
    answer({ ok: false, status: 400 });
    await expect(probeShareImage("u")).resolves.toBe("missing");
    answer({ ok: false, status: 503 });
    await expect(probeShareImage("u")).resolves.toBe("unknown");
    answer({ ok: false, status: 429 });
    await expect(probeShareImage("u")).resolves.toBe("unknown");
    answer(new Error("offline"));
    await expect(probeShareImage("u")).resolves.toBe("unknown");
  });
});

describe("since: a regenerated image is taken only once it is the new one", () => {
  const url = "https://x.supabase.co/storage/v1/object/public/seo-images/share/a.jpg";
  const head = (lastModified: string | null) => ({ ok: true, status: 200, headers: { get: (k: string) => (k.toLowerCase() === "last-modified" ? lastModified : null) } });

  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  it("takes an object modified at or after since, at second precision, and not an older one", async () => {
    const firedAt = Date.parse("2026-10-14T12:00:00.700Z");
    const fetchMock = jest.fn().mockResolvedValueOnce(head("Wed, 14 Oct 2026 11:59:59 GMT")).mockResolvedValueOnce(head("Wed, 14 Oct 2026 12:00:00 GMT"));
    global.fetch = fetchMock as unknown as typeof fetch;
    expect(await probeShareImage(url, 1, firedAt)).toBe("missing");
    expect(await probeShareImage(url, 2, firedAt)).toBe("exists");
  });

  it("takes an object without the header, and ignores the header without since", async () => {
    global.fetch = jest.fn().mockResolvedValue(head(null)) as unknown as typeof fetch;
    expect(await probeShareImage(url, 1, Date.now())).toBe("exists");
    global.fetch = jest.fn().mockResolvedValue(head("Thu, 01 Jan 2026 00:00:00 GMT")) as unknown as typeof fetch;
    expect(await probeShareImage(url, 1)).toBe("exists");
  });

  it("waits past the old file until the new one lands", async () => {
    const firedAt = Date.parse("2026-10-14T12:00:00Z");
    jest.setSystemTime(firedAt);
    const fetchMock = jest.fn().mockResolvedValueOnce(head("Wed, 14 Oct 2026 11:00:00 GMT")).mockResolvedValueOnce(head("Wed, 14 Oct 2026 12:00:05 GMT"));
    global.fetch = fetchMock as unknown as typeof fetch;
    const done = waitForShareImage(url, { since: firedAt });
    await jest.advanceTimersByTimeAsync(6_000);
    await expect(done).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
