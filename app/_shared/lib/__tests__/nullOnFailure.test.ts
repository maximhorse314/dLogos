const cacheLife = jest.fn();
const connection = jest.fn(async () => {});
jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
jest.mock("next/server", () => ({ connection: () => connection() }));
const runtimeSave = jest.fn(() => false);
jest.mock("../renderKind", () => ({ inRuntimeSave: () => runtimeSave() }));

import { Degraded, degradedIf, nullOnFailure } from "../nullOnFailure";
import { createDeployRead } from "../deployRead";

const ctx = { page: "test", slug: "jre" };
let errorLog: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  errorLog = jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

describe("nullOnFailure", () => {
  it("returns the read's value and leaves the body's lifetime alone", async () => {
    await expect(nullOnFailure("rows", async () => [1, 2], ctx)).resolves.toEqual([1, 2]);
    expect(cacheLife).not.toHaveBeenCalled();
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("logs a failed read and holds its null for seconds, never throwing inside the cache", async () => {
    await expect(nullOnFailure("rows", () => Promise.reject(new Error("57014 statement timeout")), ctx)).resolves.toBeNull();
    expect(cacheLife).toHaveBeenCalledWith("seconds");
    expect(errorLog).toHaveBeenCalledWith("[test] rows failed; held for seconds", expect.objectContaining({ slug: "jre" }));
  });

  it("holds a read that takes too long the same way", async () => {
    await expect(nullOnFailure("rows", () => new Promise(() => {}), ctx, 10)).resolves.toBeNull();
    expect(cacheLife).toHaveBeenCalledWith("seconds");
  });

  it("serves a degraded answer to this request and holds it for seconds", async () => {
    await expect(nullOnFailure("rows", async () => degradedIf(["fallback"], ["nominations"]), ctx)).resolves.toEqual(["fallback"]);
    expect(cacheLife).toHaveBeenCalledWith("seconds");
    expect(errorLog).toHaveBeenCalledWith("[test] rows degraded; held for seconds", expect.objectContaining({ slug: "jre", failed: ["nominations"] }));
  });

  it("marks an answer degraded only when a part failed", () => {
    expect(degradedIf(["a"], [])).toEqual(["a"]);
    expect(degradedIf(["a"], ["x"])).toBeInstanceOf(Degraded);
  });

  it("passes Next's own errors through (a prerender's abort)", async () => {
    const abort = { message: "fetch() rejects when the prerender is complete" };
    await expect(nullOnFailure("rows", () => Promise.reject(abort), ctx)).rejects.toBe(abort);
    expect(cacheLife).not.toHaveBeenCalled();
  });
});

describe("nullOnFailure while a page is saved at runtime", () => {
  beforeEach(() => runtimeSave.mockReturnValue(true));
  afterEach(() => runtimeSave.mockReturnValue(false));

  it("throws a failed read instead of holding it, so the save is discarded", async () => {
    const down = new Error("EMAXCONN");
    await expect(nullOnFailure("rows", () => Promise.reject(down), ctx)).rejects.toBe(down);
    expect(cacheLife).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledWith("[test] rows failed; the page is not saved", expect.objectContaining({ slug: "jre" }));
  });

  it("throws a read that takes too long", async () => {
    await expect(nullOnFailure("rows", () => new Promise(() => {}), ctx, 10)).rejects.toThrow("no answer in 10 ms");
    expect(cacheLife).not.toHaveBeenCalled();
  });

  it("throws a degraded answer instead of serving its stand-in", async () => {
    await expect(nullOnFailure("rows", async () => degradedIf(["fallback"], ["nominations"]), ctx)).rejects.toThrow(
      "[test] rows degraded (nominations): the page is not saved",
    );
    expect(cacheLife).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  it("keeps the hold for a read that opts out (inSave: hole), so the page is saved with that hole", async () => {
    await expect(nullOnFailure("og", () => Promise.reject(new Error("429")), ctx, undefined, { inSave: "hole" })).resolves.toBeNull();
    await expect(nullOnFailure("og", async () => degradedIf("fallback.png", ["og chain"]), ctx, undefined, { inSave: "hole" })).resolves.toBe(
      "fallback.png",
    );
    expect(cacheLife).toHaveBeenCalledTimes(2);
    expect(cacheLife).toHaveBeenCalledWith("seconds");
  });

  it("still returns a good answer with the body's own lifetime", async () => {
    await expect(nullOnFailure("rows", async () => [1], ctx)).resolves.toEqual([1]);
    expect(cacheLife).not.toHaveBeenCalled();
  });

  it("still passes Next's own errors through untouched", async () => {
    const abort = { message: "fetch() rejects when the prerender is complete" };
    await expect(nullOnFailure("rows", () => Promise.reject(abort), ctx)).rejects.toBe(abort);
    expect(errorLog).not.toHaveBeenCalled();
  });
});

describe("createDeployRead", () => {
  const read = createDeployRead("test");

  it("passes a value through", async () => {
    await expect(read("rows", async () => ["a"], [] as string[])).resolves.toEqual(["a"]);
    expect(connection).not.toHaveBeenCalled();
  });

  it("turns a held failure (null) into the empty shape, with no second read", async () => {
    const cached = jest.fn(async () => null);
    await expect(read("rows", cached, [] as string[])).resolves.toEqual([]);
    expect(cached).toHaveBeenCalledTimes(1);
    expect(connection).not.toHaveBeenCalled();
  });

  it("reads a throwing read again per request, then degrades to empty", async () => {
    const cached = jest.fn(() => Promise.reject(new Error("down")));
    await expect(read("rows", cached, [] as string[])).resolves.toEqual([]);
    expect(connection).toHaveBeenCalledTimes(1);
    expect(cached).toHaveBeenCalledTimes(2);
  });
});
