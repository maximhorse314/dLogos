import { dedupeKeyFor, hashForDedupe } from "../services/jobs/dedupe";

describe("dedupeKeyFor", () => {
  it("is stable regardless of variable key order", () => {
    const a = dedupeKeyFor("nomination.why_this_matters", { x: "1", y: "2" });
    const b = dedupeKeyFor("nomination.why_this_matters", { y: "2", x: "1" });
    expect(a).toBe(b);
  });

  it("differs when payload differs", () => {
    const a = dedupeKeyFor("nomination.why_this_matters", { x: "1" });
    const b = dedupeKeyFor("nomination.why_this_matters", { x: "2" });
    expect(a).not.toBe(b);
  });

  it("includes providerOverride in the hash", () => {
    const a = dedupeKeyFor("k", { x: "1" });
    const b = dedupeKeyFor("k", { x: "1" }, "grok");
    expect(a).not.toBe(b);
  });
});

describe("hashForDedupe", () => {
  it("is stable regardless of object key order", () => {
    const a = hashForDedupe({ operations: [{ table: "topics", action: "insert", rows: [{ x: 1, y: 2 }] }] });
    const b = hashForDedupe({ operations: [{ action: "insert", table: "topics", rows: [{ y: 2, x: 1 }] }] });
    expect(a).toBe(b);
  });

  it("differs when content differs", () => {
    expect(hashForDedupe({ a: 1 })).not.toBe(hashForDedupe({ a: 2 }));
  });
});
