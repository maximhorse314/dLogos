/**
 * The picker's browser reads (`islands/pickerReads.ts`): one call per key, started on a microtask
 * (never inside a render), never rejecting, carrying React's thenable fields once settled, and
 * announcing every settle to the stage. Module state is per test (`jest.resetModules`).
 */
import type * as PickerReads from "../islands/pickerReads";
import type { Mark } from "../islands/PickerStage";

let reads: typeof PickerReads;

beforeEach(() => {
  jest.resetModules();
  reads = require("../islands/pickerReads");
});

afterEach(() => jest.restoreAllMocks());

/** Lets every queued microtask (and the read's `.then` chain) run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const mark = (key: string): Mark => ({ key, name: key.toUpperCase(), src: "", initials: "X" });

describe("read", () => {
  it("never calls run synchronously: the call starts on a microtask", async () => {
    const run = jest.fn(async () => 1);
    reads.read("rail:a", run, 0);
    expect(run).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("answers the same promise for the same key, calling run once", async () => {
    const run = jest.fn(async () => "x");
    const first = reads.read("marks:a:b", run, "fallback");
    const second = reads.read("marks:a:b", run, "fallback");
    expect(second).toBe(first);
    await expect(first).resolves.toBe("x");
    expect(reads.read("marks:a:b", run, "fallback")).toBe(first);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("resolves a rejected run to the fallback, logging the failure", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const entry = reads.read("pair:q", () => Promise.reject(new Error("boom")), null);
    await expect(entry).resolves.toBeNull();
    expect(entry.status).toBe("fulfilled");
    expect(entry.status === "fulfilled" && entry.value).toBeNull();
    expect(error).toHaveBeenCalledWith("[nominate] picker read failed", "pair:q", expect.any(Error));
  });

  it("carries status fulfilled and its value once settled, nothing before", async () => {
    const entry = reads.read("rail:b", async () => ({ n: 7 }), null);
    expect(entry.status).toBeUndefined();
    await entry;
    expect(entry.status).toBe("fulfilled");
    expect(entry.status === "fulfilled" && entry.value).toEqual({ n: 7 });
  });
});

describe("subscribe / version", () => {
  it("bumps version and calls every subscriber once per settle", async () => {
    const one = jest.fn();
    const two = jest.fn();
    reads.subscribe(one);
    const unsubscribe = reads.subscribe(two);
    expect(reads.version()).toBe(0);

    await reads.read("k1", async () => 1, 0);
    expect(reads.version()).toBe(1);
    expect(one).toHaveBeenCalledTimes(1);
    expect(two).toHaveBeenCalledTimes(1);

    jest.spyOn(console, "error").mockImplementation(() => undefined);
    await reads.read("k2", () => Promise.reject(new Error("x")), 0);
    expect(reads.version()).toBe(2);
    expect(one).toHaveBeenCalledTimes(2);
    expect(two).toHaveBeenCalledTimes(2);

    unsubscribe();
    await reads.read("k3", async () => 3, 0);
    expect(reads.version()).toBe(3);
    expect(one).toHaveBeenCalledTimes(3);
    expect(two).toHaveBeenCalledTimes(2);
  });

  it("does not bump on a cached ask", async () => {
    const listener = jest.fn();
    reads.subscribe(listener);
    await reads.read("same", async () => 1, 0);
    await reads.read("same", async () => 2, 0);
    await flush();
    expect(reads.version()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("forget", () => {
  it("drops only the keys under the prefix: the next ask reads again", async () => {
    await reads.read("pair:a", async () => "a", null);
    await reads.read("pair:b", async () => "b", null);
    await reads.read("marks:x:", async () => "m", null);
    await reads.read("rail:speaker:flow:[]", async () => "r", null);

    reads.forget("pair:");

    expect(reads.peek("pair:a")).toBeUndefined();
    expect(reads.peek("pair:b")).toBeUndefined();
    expect(reads.peek("marks:x:")).toBeDefined();
    expect(reads.peek("rail:speaker:flow:[]")).toBeDefined();

    const again = jest.fn(async () => "a2");
    await expect(reads.read("pair:a", again, null)).resolves.toBe("a2");
    expect(again).toHaveBeenCalledTimes(1);
  });
});

describe("peek / valueOf", () => {
  it("peek never starts a read", async () => {
    expect(reads.peek("nothing")).toBeUndefined();
    await flush();
    expect(reads.peek("nothing")).toBeUndefined();
    expect(reads.version()).toBe(0);
  });

  it("peek answers the read made under the key", () => {
    const entry = reads.read("rail:c", async () => 1, 0);
    expect(reads.peek("rail:c")).toBe(entry);
  });

  it("valueOf is undefined while on its way, the value once settled", async () => {
    const entry = reads.read("rail:d", async () => "done", "fallback");
    expect(reads.valueOf(entry)).toBeUndefined();
    await entry;
    expect(reads.valueOf(entry)).toBe("done");
    expect(reads.valueOf(reads.peek<string>("rail:d"))).toBe("done");
  });

  it("valueOf of no read is undefined", () => {
    expect(reads.valueOf(null)).toBeUndefined();
    expect(reads.valueOf(undefined)).toBeUndefined();
  });

  it("valueOf keeps a settled null (a failed read) apart from on its way", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const entry = reads.read("pair:z", () => Promise.reject(new Error("x")), null);
    expect(reads.valueOf(entry)).toBeUndefined();
    await entry;
    expect(reads.valueOf(entry)).toBeNull();
  });
});

describe("rememberMark / recallMark", () => {
  it("keeps a mark under an explicit key, per side", () => {
    const answered = mark("demis-hassabis-2");
    reads.rememberMark("speaker", answered, "demis-hassabis");
    expect(reads.recallMark("speaker", "demis-hassabis")).toBe(answered);
    expect(reads.recallMark("speaker", "demis-hassabis-2")).toBeUndefined();
    expect(reads.recallMark("show", "demis-hassabis")).toBeUndefined();
  });

  it("keys by the mark's own key by default", () => {
    const show = mark("dwarkesh");
    reads.rememberMark("show", show);
    expect(reads.recallMark("show", "dwarkesh")).toBe(show);
    expect(reads.recallMark("speaker", "dwarkesh")).toBeUndefined();
  });

  it("a later mark under the same key replaces the earlier one", () => {
    reads.rememberMark("speaker", mark("a"), "slug");
    const later = mark("b");
    reads.rememberMark("speaker", later, "slug");
    expect(reads.recallMark("speaker", "slug")).toBe(later);
  });
});

/* The page's own answer for its URL (`PublishPickerAnswer`), handed to the reads under the keys the picker asks by. */
describe("seed", () => {
  it("is settled at once: status fulfilled, its value, before any microtask", () => {
    reads.seed("pair:q", { n: 1 });
    const entry = reads.peek<{ n: number }>("pair:q");
    expect(entry?.status).toBe("fulfilled");
    expect(entry?.status === "fulfilled" && entry.value).toEqual({ n: 1 });
    expect(reads.valueOf(entry)).toEqual({ n: 1 });
  });

  it("keeps a seeded null apart from on its way (the holes could not answer)", () => {
    reads.seed(reads.servedKey("q"), null);
    expect(reads.valueOf(reads.peek(reads.servedKey("q")))).toBeNull();
  });

  it("replaces a pending read under the key; the next ask finds the seeded answer and runs nothing", async () => {
    const pending = reads.read("pair:p", () => new Promise<string>(() => undefined), "fallback");
    await Promise.resolve();
    expect(pending.status).toBeUndefined();

    reads.seed("pair:p", "answered");
    const seeded = reads.peek<string>("pair:p");
    expect(seeded).not.toBe(pending);
    expect(reads.valueOf(seeded)).toBe("answered");

    const run = jest.fn(async () => "asked");
    expect(reads.read("pair:p", run, "fallback")).toBe(seeded);
    await flush();
    expect(run).not.toHaveBeenCalled();
  });

  it("bumps version and notifies every subscriber once", () => {
    const listener = jest.fn();
    reads.subscribe(listener);
    expect(reads.version()).toBe(0);
    reads.seed("marks:a:", { speaker: null, show: null });
    expect(reads.version()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("the keys", () => {
  it("pairKey and marksKey are the formats the picker asked by inline", () => {
    expect(reads.pairKey("podcast=jre&guest=naval")).toBe("pair:podcast=jre&guest=naval");
    expect(reads.marksKey("naval", "jre")).toBe("marks:naval:jre");
    expect(reads.marksKey("naval", null)).toBe("marks:naval:");
    expect(reads.marksKey(null, "jre")).toBe("marks::jre");
  });

  it("forget(\"pair:\") drops the page's answer (servedKey) with the pair's reads, never the marks", () => {
    reads.seed(reads.servedKey("podcast=jre&guest=naval"), null);
    reads.seed(reads.pairKey("podcast=jre&guest=naval"), "pair");
    reads.seed(reads.marksKey("naval", null), "marks");

    reads.forget("pair:");

    expect(reads.peek(reads.servedKey("podcast=jre&guest=naval"))).toBeUndefined();
    expect(reads.peek(reads.pairKey("podcast=jre&guest=naval"))).toBeUndefined();
    expect(reads.valueOf(reads.peek(reads.marksKey("naval", null)))).toBe("marks");
  });
});
