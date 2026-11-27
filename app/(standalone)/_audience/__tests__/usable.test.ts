const cacheLife = jest.fn();
jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
jest.mock("@/app/_shared/lib/showcase", () => ({ recentPublicVoters: jest.fn() }));
jest.mock("@/app/_shared/lib/imageLoads", () => ({ photoLoads: jest.fn(), artworkLoads: jest.fn() }));

import { Unusable, usable } from "../media";

/** A persona page's deploy-tier read: an unusable answer and a failure are both `null`, never a throw inside the cache. */
describe("usable", () => {
  let errorLog: jest.SpyInstance;
  beforeEach(() => {
    jest.clearAllMocks();
    errorLog = jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => errorLog.mockRestore());

  it("returns a usable answer", async () => {
    await expect(usable("sponsors totals", async () => ({ votes: 3 }))).resolves.toEqual({ votes: 3 });
    expect(cacheLife).not.toHaveBeenCalled();
  });

  it("turns an unusable answer into null quietly (the body holds it for seconds)", async () => {
    await expect(usable("sponsors totals", () => Promise.reject(new Unusable("totals: unknown")))).resolves.toBeNull();
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("turns a failed read into null, logged and held for seconds, instead of failing the build", async () => {
    await expect(usable("sponsors totals", () => Promise.reject(new Error("57014")))).resolves.toBeNull();
    expect(cacheLife).toHaveBeenCalledWith("seconds");
    expect(errorLog).toHaveBeenCalledWith("[audience] sponsors totals failed; held for seconds", expect.anything());
  });
});
