/**
 * `linkTwitter`'s real failure contract, mirroring useGoogle.test.ts's
 * reasoning: the hook catches internally and toasts, it never rejects, and
 * the return value is the only honest failure signal a caller has.
 */
import { act, renderHook } from "@testing-library/react";

const mockSignInWithOAuth = jest.fn();
const mockToast = jest.fn();

jest.mock("@/services/frontendAuthService", () => ({
  frontendAuthService: {
    getClient: () => ({
      auth: {
        signInWithOAuth: (...args: unknown[]) => mockSignInWithOAuth(...args),
      },
    }),
  },
}));

jest.mock("@/components/ui/use-toast", () => ({
  useToast: () => ({ toast: (...args: unknown[]) => mockToast(...args) }),
}));

jest.mock("@/utils/userStorage", () => ({ updateUserInfo: jest.fn() }));

import { useTwitter } from "../useTwitter";

beforeEach(() => {
  mockSignInWithOAuth.mockReset();
  mockToast.mockReset();
});

describe("useTwitter().linkTwitter — the real hook", () => {
  it("resolves true when the OAuth dispatch succeeds", async () => {
    mockSignInWithOAuth.mockResolvedValueOnce({ data: { url: "https://x" }, error: null });
    const { result } = renderHook(() => useTwitter());

    let ok: boolean = false;
    await act(async () => {
      ok = await result.current.linkTwitter({ redirectCallback: "signin-with-x-callback" });
    });

    expect(ok).toBe(true);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("resolves FALSE — not a rejection — when Supabase answers with an error", async () => {
    mockSignInWithOAuth.mockResolvedValueOnce({
      data: null,
      error: new Error("provider unavailable"),
    });
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useTwitter());

    let ok: boolean = false;
    await act(async () => {
      ok = await result.current.linkTwitter({ redirectCallback: "signin-with-x-callback" });
    });

    expect(ok).toBe(false);
    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith("Error connecting to X:", expect.any(Error));
    errorSpy.mockRestore();
  });

  it("resolves false when the underlying call rejects outright (network failure)", async () => {
    mockSignInWithOAuth.mockRejectedValueOnce(new Error("network down"));
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useTwitter());

    let ok: boolean = false;
    await act(async () => {
      ok = await result.current.linkTwitter({ redirectCallback: "signin-with-x-callback" });
    });

    expect(ok).toBe(false);
    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith("Error connecting to X:", expect.any(Error));
    errorSpy.mockRestore();
  });
});
