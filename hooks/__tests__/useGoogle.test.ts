/**
 * The REAL failure contract of `signInWithGoogle`, at the hook level — the
 * thing round 2's review found missing. The hook catches internally and
 * toasts; it never rejects. A caller that needs to know "did the redirect
 * actually happen" (AuthenticationDialog's onOAuthRedirectFailed) has to read
 * the RETURN VALUE, not a caught error. Only the boundary this hook actually
 * calls (`frontendAuthService`'s Supabase client) and the toast hook are
 * mocked; `signInWithGoogle` itself is the real implementation under test.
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

import { useGoogle } from "../useGoogle";

beforeEach(() => {
  mockSignInWithOAuth.mockReset();
  mockToast.mockReset();
});

describe("useGoogle().signInWithGoogle — the real hook", () => {
  it("resolves true when the OAuth dispatch succeeds", async () => {
    mockSignInWithOAuth.mockResolvedValueOnce({ data: { url: "https://x" }, error: null });
    const { result } = renderHook(() => useGoogle());

    let ok: boolean = false;
    await act(async () => {
      ok = await result.current.signInWithGoogle();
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
    const { result } = renderHook(() => useGoogle());

    // The whole point: this must NOT throw. A caller awaiting it without a
    // try/catch (most fire-and-forget call sites in this app) must still get
    // an answer, not an unhandled rejection.
    let ok: boolean = false;
    await act(async () => {
      ok = await result.current.signInWithGoogle();
    });

    expect(ok).toBe(false);
    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith("Error signing in with Google:", expect.any(Error));
    errorSpy.mockRestore();
  });

  it("resolves false when the underlying call rejects outright (network failure)", async () => {
    mockSignInWithOAuth.mockRejectedValueOnce(new Error("network down"));
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useGoogle());

    let ok: boolean = false;
    await act(async () => {
      ok = await result.current.signInWithGoogle();
    });

    expect(ok).toBe(false);
    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith("Error signing in with Google:", expect.any(Error));
    errorSpy.mockRestore();
  });
});
