import { createWaves, type WaveSlot } from "../waves";

/** A promise settled from outside. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Lets every queued microtask run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** One request's waves. */
function request() {
  const slot: WaveSlot = { wave1: null };
  return createWaves(() => slot);
}

describe("waves", () => {
  it("starts a wave-2 read only once wave 1 has answered, and right then", async () => {
    const { startWave1, inWave2 } = request();
    const gate = deferred<string>();
    const order: string[] = [];
    void startWave1(() => gate.promise);
    const second = inWave2(() => {
      order.push("wave 2 started");
      return "board";
    });
    await flush();
    expect(order).toEqual([]);
    order.push("gate answered");
    gate.resolve("show");
    await expect(second).resolves.toBe("board");
    expect(order).toEqual(["gate answered", "wave 2 started"]);
  });

  it("starts wave 2 when wave 1 fails (a failed gate never stops it), and returns the gate's own rejection", async () => {
    const { startWave1, inWave2 } = request();
    const gate = deferred<string>();
    const wave1 = startWave1(() => gate.promise);
    const read = jest.fn(() => "sections");
    const second = inWave2(read);
    gate.reject(new Error("gate failed"));
    await expect(wave1).rejects.toThrow("gate failed");
    await expect(second).resolves.toBe("sections");
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("starts wave 2 when the wave-1 read throws before it returns a promise", async () => {
    const { startWave1, inWave2 } = request();
    const wave1 = startWave1((): Promise<string> => {
      throw new Error("sync throw");
    });
    await expect(wave1).rejects.toThrow("sync throw");
    await expect(inWave2(() => "live")).resolves.toBe("live");
  });

  it("never waits past wave 1: a wave-2 read asked after wave 1 settled starts at once", async () => {
    const { startWave1, inWave2 } = request();
    await startWave1(() => Promise.resolve("show"));
    const read = jest.fn(() => "episodes");
    const second = inWave2(read);
    await Promise.resolve();
    await Promise.resolve();
    expect(read).toHaveBeenCalledTimes(1);
    await expect(second).resolves.toBe("episodes");
  });

  it("starts at once where the page started no wave 1 (a Server Action, a loader called alone)", async () => {
    const { inWave2 } = request();
    await expect(inWave2(() => "rows")).resolves.toBe("rows");
  });

  it("waits for every wave-1 read the page started", async () => {
    const { startWave1, inWave2 } = request();
    const a = deferred<void>();
    const b = deferred<void>();
    void startWave1(() => a.promise);
    void startWave1(() => b.promise);
    const read = jest.fn(() => "content");
    const second = inWave2(read);
    a.resolve();
    await flush();
    expect(read).not.toHaveBeenCalled();
    b.reject(new Error("viewer failed"));
    await expect(second).resolves.toBe("content");
  });

  it("a wave-2 read's own failure is its caller's (the barrier never swallows it)", async () => {
    const { startWave1, inWave2 } = request();
    void startWave1(() => Promise.resolve());
    await expect(inWave2(() => Promise.reject(new Error("board failed")))).rejects.toThrow("board failed");
  });
});
