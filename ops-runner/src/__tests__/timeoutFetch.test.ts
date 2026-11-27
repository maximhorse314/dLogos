import { makeTimeoutFetch } from "../services/timeoutFetch";

describe("makeTimeoutFetch", () => {
  it("passes through a fast response unchanged", async () => {
    const base = jest.fn(async () => new Response("ok"));
    const f = makeTimeoutFetch(1000, base as unknown as typeof fetch);
    const res = await f("http://x");
    expect(await res.text()).toBe("ok");
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("aborts (rejects) when the underlying fetch outlives the timeout", async () => {
    // A fetch that never resolves on its own — only the abort signal ends it.
    const hanging = (_input: unknown, init?: { signal?: AbortSignal }) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted by timeout")));
      });
    const f = makeTimeoutFetch(20, hanging as unknown as typeof fetch);
    await expect(f("http://x")).rejects.toThrow(/aborted/);
  });
});
