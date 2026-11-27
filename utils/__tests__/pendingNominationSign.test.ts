import {
  setPendingSign,
  getPendingSign,
  clearPendingSign,
  PENDING_SIGN_TTL_MS,
} from "@/utils/pendingNominationSign";

const baseInput = {
  podcastId: "11111111-1111-1111-1111-111111111111",
  xHandle: "elonmusk",
  isPublic: true,
  comment: null,
  returnTo: "/podcasts/test/guests/elonmusk",
};

beforeEach(() => {
  localStorage.clear();
  jest.useRealTimers();
});

describe("pendingNominationSign", () => {
  it("set + get round-trips the payload and stamps expiresAt", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-05-27T00:00:00Z"));
    setPendingSign(baseInput);
    const got = getPendingSign();
    expect(got).toEqual({
      ...baseInput,
      expiresAt: Date.parse("2026-05-27T00:00:00Z") + PENDING_SIGN_TTL_MS,
    });
  });

  it("getPendingSign returns null and clears storage when expired", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-05-27T00:00:00Z"));
    setPendingSign(baseInput);
    jest.setSystemTime(new Date("2026-05-27T00:11:00Z")); // 11 min later
    expect(getPendingSign()).toBeNull();
    expect(localStorage.getItem("pendingNominationSign")).toBeNull();
  });

  it("getPendingSign returns null when missing", () => {
    expect(getPendingSign()).toBeNull();
  });

  it("getPendingSign returns null and clears storage when JSON is corrupt", () => {
    localStorage.setItem("pendingNominationSign", "{not json");
    expect(getPendingSign()).toBeNull();
    expect(localStorage.getItem("pendingNominationSign")).toBeNull();
  });

  it("clearPendingSign removes the key", () => {
    setPendingSign(baseInput);
    clearPendingSign();
    expect(localStorage.getItem("pendingNominationSign")).toBeNull();
  });

  it("setPendingSign is safe when localStorage is unavailable (SSR / disabled storage)", () => {
    const originalLocalStorage = window.localStorage;
    Object.defineProperty(window, "localStorage", {
      value: undefined,
      configurable: true,
    });
    expect(() => setPendingSign(baseInput)).not.toThrow();
    expect(getPendingSign()).toBeNull();
    Object.defineProperty(window, "localStorage", {
      value: originalLocalStorage,
      configurable: true,
    });
  });
});
