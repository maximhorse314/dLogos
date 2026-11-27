/** @jest-environment node */
const runXProfileActor = jest.fn();
let token = true;
jest.mock("@/services/apify", () => ({ runXProfileActor: (...a: unknown[]) => runXProfileActor(...a), hasApifyToken: () => token }));
let demo = false;
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: () => demo }));
jest.mock("@/utils/asyncQueue", () => ({
  // Retries without waiting: the policy (which errors retry, how often) is what is under test.
  retryWithBackoff: async (fn: () => Promise<unknown>, opts: { maxRetries: number; isRetryable: (e: unknown) => boolean }) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fn();
      } catch (error) {
        if (attempt === opts.maxRetries || !opts.isRetryable(error)) throw error;
      }
    }
  },
}));

import { getProfile, highResAvatar, splitName } from "@/services/xProfiles";

const ITEM = { id: 42, status: "active", name: " Ada Lovelace ", desc: "Math.", avatar: "https://pbs.twimg.com/a/ada_normal.jpg", sub_count: 12_000 };

let seq = 0;
const handle = () => `ada_${++seq}`;
beforeEach(() => {
  jest.clearAllMocks();
  token = true;
  demo = false;
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("getProfile", () => {
  it("maps the scrape: canonical handle, X id, trimmed name, full-size photo, followers", async () => {
    const h = handle();
    runXProfileActor.mockResolvedValueOnce(ITEM);
    expect(await getProfile(`@${h.toUpperCase()}`)).toEqual({
      handle: `@${h}`,
      id: "42",
      name: "Ada Lovelace",
      bio: "Math.",
      avatarUrl: "https://pbs.twimg.com/a/ada.jpg",
      followers: 12_000,
    });
    expect(runXProfileActor).toHaveBeenCalledWith(h);
  });

  it("caches an answer, a 'nobody' too, per handle", async () => {
    const h = handle();
    runXProfileActor.mockResolvedValueOnce(null);
    expect(await getProfile(h)).toBeNull();
    expect(await getProfile(`@${h}`)).toBeNull();
    expect(runXProfileActor).toHaveBeenCalledTimes(1);
  });

  it("retries a memory-limit or timeout error twice, then is unavailable", async () => {
    const h = handle();
    runXProfileActor.mockRejectedValue(new Error("Actor run exceeded the memory limit"));
    await expect(getProfile(h)).rejects.toMatchObject({ code: "unavailable" });
    expect(runXProfileActor).toHaveBeenCalledTimes(3);
  });

  it("does not retry another failure", async () => {
    runXProfileActor.mockRejectedValueOnce(new Error("401 invalid token"));
    await expect(getProfile(handle())).rejects.toMatchObject({ code: "unavailable" });
    expect(runXProfileActor).toHaveBeenCalledTimes(1);
  });

  it("no token: unavailable without a call; demo mode or no handle: null without a call", async () => {
    token = false;
    await expect(getProfile(handle())).rejects.toMatchObject({ code: "unavailable" });
    token = true;
    demo = true;
    expect(await getProfile(handle())).toBeNull();
    demo = false;
    expect(await getProfile("  ")).toBeNull();
    expect(runXProfileActor).not.toHaveBeenCalled();
  });
});

describe("helpers", () => {
  it("highResAvatar drops X's _normal suffix only", () => {
    expect(highResAvatar("https://pbs.twimg.com/x_normal.png")).toBe("https://pbs.twimg.com/x.png");
    expect(highResAvatar("https://cdn.test/x.png")).toBe("https://cdn.test/x.png");
    expect(highResAvatar(null)).toBeNull();
  });

  it("splitName: the first word, then the rest", () => {
    expect(splitName("Ada King Lovelace")).toEqual({ firstName: "Ada", lastName: "King Lovelace" });
    expect(splitName("Cher")).toEqual({ firstName: "Cher", lastName: null });
    expect(splitName(null)).toEqual({ firstName: null, lastName: null });
  });
});
