import { DemoStore, getDemoStore } from "../store";

afterEach(() => {
  delete process.env.DEMO_STRICT;
  jest.restoreAllMocks();
});

describe("DemoStore", () => {
  it("seeds and serves live table arrays", () => {
    const store = new DemoStore();
    store.seed({ podcasts: [{ id: "pod-1", name: "JRE" }] });
    expect(store.table("podcasts")).toHaveLength(1);
    expect(store.table("podcasts")[0].name).toBe("JRE");
  });

  it("reset restores the fixture baseline after mutation", () => {
    const store = new DemoStore();
    store.seed({ sigs: [{ id: "s1" }] });
    store.table("sigs").push({ id: "s2" });
    expect(store.table("sigs")).toHaveLength(2);
    store.reset();
    expect(store.table("sigs")).toHaveLength(1);
    expect(store.table("sigs")[0].id).toBe("s1");
  });

  it("seed deep-clones fixtures so mutations never touch the source", () => {
    const fixtures = { t: [{ id: "1", nested: { n: 1 } }] };
    const store = new DemoStore();
    store.seed(fixtures);
    (store.table("t")[0].nested as { n: number }).n = 99;
    store.reset();
    expect((store.table("t")[0].nested as { n: number }).n).toBe(1);
    expect(fixtures.t[0].nested.n).toBe(1);
  });

  it("warns once (not per access) for an un-fixtured table and serves empty", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const store = new DemoStore();
    store.seed({});
    expect(store.table("mystery_table")).toEqual([]);
    expect(store.table("mystery_table")).toEqual([]);
    const calls = warn.mock.calls.filter((c) => String(c[0]).includes("mystery_table"));
    expect(calls).toHaveLength(1);
  });

  it("auto-creates un-fixtured tables so writes stick", () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    const store = new DemoStore();
    store.seed({});
    store.table("new_table").push({ id: "x" });
    expect(store.table("new_table")).toHaveLength(1);
  });

  it("throws on un-fixtured table access when DEMO_STRICT=1", () => {
    process.env.DEMO_STRICT = "1";
    const store = new DemoStore();
    store.seed({});
    expect(() => store.table("mystery_table")).toThrow(/un-fixtured table "mystery_table"/);
  });

  it("snapshot returns a copy, not a live reference", () => {
    const store = new DemoStore();
    store.seed({ t: [{ id: "1" }] });
    const snap = store.snapshot("t");
    snap.push({ id: "2" });
    expect(store.table("t")).toHaveLength(1);
  });

  it("replaceTable swaps rows wholesale", () => {
    const store = new DemoStore();
    store.seed({ t: [{ id: "1" }, { id: "2" }] });
    store.replaceTable("t", [{ id: "2" }]);
    expect(store.table("t")).toHaveLength(1);
  });

  it("isSeeded flips on first seed and survives reset", () => {
    const store = new DemoStore();
    expect(store.isSeeded()).toBe(false);
    store.seed({ t: [] });
    expect(store.isSeeded()).toBe(true);
    store.reset();
    expect(store.isSeeded()).toBe(true);
  });
});

describe("getDemoStore (globalThis singleton)", () => {
  it("returns the same instance across calls", () => {
    expect(getDemoStore()).toBe(getDemoStore());
  });

  it("shares data across separate module copies (Next per-route bundle simulation)", () => {
    getDemoStore().seed({ bundle_test: [{ id: "1" }] });
    // isolateModules gives us a fresh copy of the module, like a second
    // webpack bundle in Next dev. Both copies must see the same store.
    let secondCopy: typeof import("../store") | undefined;
    jest.isolateModules(() => {
       
      secondCopy = require("../store");
    });
    expect(secondCopy).toBeDefined();
    expect(secondCopy!.getDemoStore().table("bundle_test")).toHaveLength(1);
    // and writes from the second copy are visible to the first
    secondCopy!.getDemoStore().table("bundle_test").push({ id: "2" });
    expect(getDemoStore().table("bundle_test")).toHaveLength(2);
  });
});
