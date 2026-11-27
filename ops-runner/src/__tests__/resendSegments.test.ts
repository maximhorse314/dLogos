import { ensureSegment } from "../services/resend/segments";
import { __resetThrottleForTests } from "../services/resend/callResend";
import { fakeSegmentsDb } from "./helpers/fakeSegmentsDb";

beforeEach(() => __resetThrottleForTests());

function depsWith(cacheId: string | null) {
  const created = { calls: 0 };
  const db = fakeSegmentsDb(cacheId ? { "guest:x": cacheId } : {});
  const resend: any = { segments: { create: async () => { created.calls += 1; return { data: { id: "new-seg" }, error: null }; }, remove: async () => ({}) } };
  return { deps: { resend, db, enabled: true } as any, created };
}

describe("ensureSegment", () => {
  it("returns the cached id without creating when present", async () => {
    const { deps, created } = depsWith("cached-seg");
    const id = await ensureSegment({ key: "guest:x", name: "X Supporters" }, deps);
    expect(id).toBe("cached-seg");
    expect(created.calls).toBe(0);
  });

  it("creates only when the cache misses", async () => {
    const { deps, created } = depsWith(null);
    const id = await ensureSegment({ key: "guest:y", name: "Y Supporters" }, deps);
    expect(created.calls).toBe(1);
    expect(id).toBe("new-seg");
  });
});
