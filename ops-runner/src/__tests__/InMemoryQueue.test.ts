import { InMemoryQueue } from "../queue/InMemoryQueue";

function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

// Let queued microtasks/promise callbacks settle.
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
}

describe("InMemoryQueue", () => {
  it("drops a duplicate while the key is in flight, running the handler once", async () => {
    const gate = deferred();
    const calls: string[] = [];
    const q = new InMemoryQueue<string>({
      name: "t",
      concurrency: 1,
      handler: async (p) => { calls.push(p); await gate.promise; },
    });

    const first = q.enqueue("k", "a");   // claims slot, awaits gate
    const second = q.enqueue("k", "b");  // same key, in flight → dropped

    expect(first.deduped).toBe(false);
    expect(second.deduped).toBe(true);

    gate.resolve();
    await flush();
    expect(calls).toEqual(["a"]);
  });

  it("respects the concurrency limit", async () => {
    const gate = deferred();
    let active = 0;
    let maxActive = 0;
    const q = new InMemoryQueue<number>({
      name: "t",
      concurrency: 2,
      handler: async () => { active++; maxActive = Math.max(maxActive, active); await gate.promise; active--; },
    });

    q.enqueue("1", 1);
    q.enqueue("2", 2);
    q.enqueue("3", 3);
    await flush();

    expect(q.inFlight()).toBe(2);
    expect(maxActive).toBe(2);

    gate.resolve();
    await flush();
    expect(maxActive).toBe(2);
    expect(q.inFlight()).toBe(0);
    expect(q.size()).toBe(0);
  });

  it("isolates handler errors and releases the key", async () => {
    const q = new InMemoryQueue<string>({
      name: "t",
      concurrency: 1,
      handler: async (p) => { if (p === "bad") throw new Error("boom"); },
    });

    expect(q.enqueue("k", "bad").deduped).toBe(false);
    await flush();
    // Key released after failure → can enqueue again.
    expect(q.enqueue("k", "ok").deduped).toBe(false);
    await flush();
  });
});
