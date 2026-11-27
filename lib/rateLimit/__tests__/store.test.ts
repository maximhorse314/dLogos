/** @jest-environment node */
import { createMemoryStore, memoryStore, rateLimitStore } from "@/lib/rateLimit/store";

describe("createMemoryStore", () => {
  it("allows max hits per window, refuses the next, and opens a new window after it", async () => {
    let t = 1_000;
    const store = createMemoryStore(() => t);
    expect(await store.hit("ip:k", 2, 60_000)).toBe(true);
    expect(await store.hit("ip:k", 2, 60_000)).toBe(true);
    expect(await store.hit("ip:k", 2, 60_000)).toBe(false);
    expect(await store.hit("ip:other", 2, 60_000)).toBe(true);
    t += 60_001;
    expect(await store.hit("ip:k", 2, 60_000)).toBe(true);
  });

  it("sweeps expired windows once it holds many keys", async () => {
    let t = 0;
    const store = createMemoryStore(() => t);
    for (let i = 0; i < 10_000; i++) await store.hit(`k${i}`, 1, 10);
    expect(store.size()).toBe(10_000);
    t = 100;
    await store.hit("fresh", 1, 10);
    expect(store.size()).toBe(1);
  });

  it("holds a daily window, expires it on the next read, and sweeps expired days", async () => {
    const DAY = 86_400_000;
    let t = 0;
    const store = createMemoryStore(() => t);
    expect(await store.hit("viewer:p1:/uploads", 1, DAY)).toBe(true);
    t = DAY - 1;
    expect(await store.hit("viewer:p1:/uploads", 1, DAY)).toBe(false);
    t = DAY + 1;
    expect(await store.hit("viewer:p1:/uploads", 1, DAY)).toBe(true);
    expect(store.size()).toBe(1);
  });

  it("is the one store every limiter uses", () => {
    expect(rateLimitStore).toBe(memoryStore);
  });
});

describe("one budget across the doors", () => {
  it("apiSecurity.rateLimit and guard's limit count in the same map", async () => {
    const { rateLimit } = await import("@/utils/apiSecurity");
    const { limit } = await import("@/lib/guard/steps");
    expect(await rateLimit("9.9.9.9", 2, 60_000, "/api/v2/shared")).toBe(true);
    await expect(limit("9.9.9.9", { key: "/api/v2/shared", max: 2 })).resolves.toBeUndefined();
    await expect(limit("9.9.9.9", { key: "/api/v2/shared", max: 2 })).rejects.toMatchObject({ code: "rate_limited" });
    expect(await rateLimit("9.9.9.9", 2, 60_000, "/api/v2/shared")).toBe(false);
  });
});
