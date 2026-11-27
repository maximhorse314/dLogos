import { register, getRegistration } from "../queue/registry";
import { InMemoryQueue } from "../queue/InMemoryQueue";

describe("registry", () => {
  it("registers and retrieves a job type", () => {
    const queue = new InMemoryQueue<{ id: string }>({ name: "demo", handler: async () => {} });
    register({ type: "demo", queue, dedupeKeyOf: (p) => p.id });

    const reg = getRegistration("demo");
    expect(reg?.type).toBe("demo");
    expect(reg?.dedupeKeyOf({ id: "x" })).toBe("x");
  });

  it("returns undefined for an unknown type", () => {
    expect(getRegistration("nope")).toBeUndefined();
  });
});
