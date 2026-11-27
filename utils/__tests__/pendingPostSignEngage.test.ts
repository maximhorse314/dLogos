import {
  setPendingPostSignEngage,
  getPendingPostSignEngage,
  clearPendingPostSignEngage,
  PENDING_POST_SIGN_ENGAGE_TTL_MS,
} from "@/utils/pendingPostSignEngage";

const baseInput = {
  podcastId: "11111111-1111-1111-1111-111111111111",
  xHandle: "elonmusk",
};

beforeEach(() => {
  localStorage.clear();
  jest.useRealTimers();
});

describe("pendingPostSignEngage", () => {
  it("round-trips podcastId + xHandle and stamps expiresAt", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-05-27T00:00:00Z"));
    setPendingPostSignEngage(baseInput);
    expect(getPendingPostSignEngage()).toEqual({
      ...baseInput,
      expiresAt: Date.parse("2026-05-27T00:00:00Z") + PENDING_POST_SIGN_ENGAGE_TTL_MS,
    });
  });

  it("expires after the TTL elapses and clears storage on read", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-05-27T00:00:00Z"));
    setPendingPostSignEngage(baseInput);
    // TTL is short (60s) — advance well past it.
    jest.setSystemTime(new Date("2026-05-27T00:02:00Z"));
    expect(getPendingPostSignEngage()).toBeNull();
    expect(localStorage.getItem("pendingPostSignEngage")).toBeNull();
  });

  it("returns null when the key is missing", () => {
    expect(getPendingPostSignEngage()).toBeNull();
  });

  it("returns null and clears storage when JSON is corrupt", () => {
    localStorage.setItem("pendingPostSignEngage", "{not json");
    expect(getPendingPostSignEngage()).toBeNull();
    expect(localStorage.getItem("pendingPostSignEngage")).toBeNull();
  });

  it("clearPendingPostSignEngage removes the key", () => {
    setPendingPostSignEngage(baseInput);
    clearPendingPostSignEngage();
    expect(localStorage.getItem("pendingPostSignEngage")).toBeNull();
  });

  it("setPendingPostSignEngage is safe when localStorage is unavailable", () => {
    const originalLocalStorage = window.localStorage;
    Object.defineProperty(window, "localStorage", {
      value: undefined,
      configurable: true,
    });
    expect(() => setPendingPostSignEngage(baseInput)).not.toThrow();
    expect(getPendingPostSignEngage()).toBeNull();
    Object.defineProperty(window, "localStorage", {
      value: originalLocalStorage,
      configurable: true,
    });
  });
});
