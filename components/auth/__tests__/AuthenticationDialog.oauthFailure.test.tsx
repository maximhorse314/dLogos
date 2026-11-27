/**
 * The OAuth redirect failure contract (adversarial review, Important 3).
 * `onBeforeOAuthRedirect` fires BEFORE the provider call, so a caller with
 * survival state to write (the nominate flow's pending record) writes it
 * ahead of a redirect that has not actually happened yet. If the provider
 * dispatch itself fails — a network failure, a provider error — the browser
 * never navigated away, so anything just written has nothing to survive.
 * `onOAuthRedirectFailed` is the caller's chance to undo that write.
 *
 * CORRECTED after round 2's review: the first version of this file mocked
 * `useGoogle`/`useTwitter` to REJECT — a shape those hooks do not actually
 * have. Both hooks catch internally and toast (see useGoogle.ts /
 * useTwitter.ts); they resolve `false`, they never reject. Mocking the
 * rejection was testing a re-implementation, not the real wiring — the round
 * 3 fix made the hooks return `Promise<boolean>` and this dialog read that
 * return value, and THIS file now uses the REAL `useGoogle`/`useTwitter`
 * hooks (unmocked), stubbing only the actual boundary they call —
 * `frontendAuthService`'s Supabase client and the toast hook — so a failure
 * here is only reachable through genuine hook behaviour.
 */
import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthenticationDialog } from "../AuthenticationDialog";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn(), prefetch: jest.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: false, userInfo: null, isLoaded: true }),
}));

jest.mock("@/hooks/useOtpVerification", () => ({
  useOtpVerification: () => ({
    isLoading: false,
    error: null,
    showOtpInput: false,
    requestOtp: jest.fn(),
    verifyOtp: jest.fn(),
    resetOtpState: jest.fn(),
    setError: jest.fn(),
  }),
}));

jest.mock("@/utils/auth/lastSignInMethod", () => ({
  getLastSignInMethod: () => null,
}));

jest.mock("@/utils/userStorage", () => ({ updateUserInfo: jest.fn() }));

// The ONE boundary useGoogle/useTwitter actually call — everything above
// this line in each hook (setIsLoading, the try/catch, the return value) is
// real and unmocked.
const mockSignInWithOAuth = jest.fn();
jest.mock("@/services/frontendAuthService", () => ({
  frontendAuthService: {
    getClient: () => ({
      auth: {
        signInWithOAuth: (...args: unknown[]) => mockSignInWithOAuth(...args),
      },
    }),
  },
}));

const mockToast = jest.fn();
jest.mock("@/components/ui/use-toast", () => ({
  useToast: () => ({ toast: (...args: unknown[]) => mockToast(...args) }),
}));

beforeEach(() => {
  mockSignInWithOAuth.mockReset();
  mockToast.mockReset();
});

describe("AuthenticationDialog — OAuth redirect failure, against the REAL hooks", () => {
  it("calls onBeforeOAuthRedirect before the Google call, and onOAuthRedirectFailed when the real hook resolves false", async () => {
    // The real hook's failure shape: Supabase answers with an error object.
    // It does NOT reject the promise — this is exactly the distinction the
    // round 2 review caught.
    mockSignInWithOAuth.mockResolvedValueOnce({ data: null, error: new Error("network down") });
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const onBeforeOAuthRedirect = jest.fn();
    const onOAuthRedirectFailed = jest.fn();
    const user = userEvent.setup();

    render(
      <AuthenticationDialog
        open
        onComplete={jest.fn()}
        onBeforeOAuthRedirect={onBeforeOAuthRedirect}
        onOAuthRedirectFailed={onOAuthRedirectFailed}
      />
    );

    await user.click(screen.getByRole("button", { name: /continue with google/i }));

    // Written BEFORE the call, not after — a caller relying on this to
    // survive an actual redirect needs it there before the browser can leave.
    expect(onBeforeOAuthRedirect).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(onOAuthRedirectFailed).toHaveBeenCalledTimes(1));
    // The failure is user-visible too, not just the callback.
    expect(screen.getByText(/google authentication failed/i)).toBeInTheDocument();
    expect(errorSpy).toHaveBeenCalledWith("Error signing in with Google:", expect.any(Error));
    errorSpy.mockRestore();
  });

  it("does NOT call onOAuthRedirectFailed when Google sign-in succeeds", async () => {
    mockSignInWithOAuth.mockResolvedValueOnce({ data: { url: "https://accounts.google.com" }, error: null });
    const onOAuthRedirectFailed = jest.fn();
    const user = userEvent.setup();

    render(
      <AuthenticationDialog
        open
        onComplete={jest.fn()}
        onOAuthRedirectFailed={onOAuthRedirectFailed}
      />
    );

    await user.click(screen.getByRole("button", { name: /continue with google/i }));
    await waitFor(() => expect(mockSignInWithOAuth).toHaveBeenCalledTimes(1));

    expect(onOAuthRedirectFailed).not.toHaveBeenCalled();
    expect(screen.queryByText(/google authentication failed/i)).not.toBeInTheDocument();
  });

  it("calls onOAuthRedirectFailed on a real X sign-in failure too", async () => {
    mockSignInWithOAuth.mockResolvedValueOnce({ data: null, error: new Error("provider error") });
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const onBeforeOAuthRedirect = jest.fn();
    const onOAuthRedirectFailed = jest.fn();
    const user = userEvent.setup();

    render(
      <AuthenticationDialog
        open
        onComplete={jest.fn()}
        onBeforeOAuthRedirect={onBeforeOAuthRedirect}
        onOAuthRedirectFailed={onOAuthRedirectFailed}
      />
    );

    await user.click(screen.getByRole("button", { name: /continue with x/i }));

    expect(onBeforeOAuthRedirect).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onOAuthRedirectFailed).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/twitter authentication failed/i)).toBeInTheDocument();
    expect(errorSpy).toHaveBeenCalledWith("Error connecting to X:", expect.any(Error));
    errorSpy.mockRestore();
  });

  it("also fires on an outright rejection (network failure before Supabase answers)", async () => {
    // The other real failure shape: the call rejects outright rather than
    // resolving with an error object. useGoogle's own catch turns this into
    // `false` too — pinned here so both real shapes are covered end to end.
    mockSignInWithOAuth.mockRejectedValueOnce(new Error("network down"));
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const onOAuthRedirectFailed = jest.fn();
    const user = userEvent.setup();

    render(
      <AuthenticationDialog
        open
        onComplete={jest.fn()}
        onOAuthRedirectFailed={onOAuthRedirectFailed}
      />
    );

    await user.click(screen.getByRole("button", { name: /continue with google/i }));
    await waitFor(() => expect(onOAuthRedirectFailed).toHaveBeenCalledTimes(1));
    expect(errorSpy).toHaveBeenCalledWith("Error signing in with Google:", expect.any(Error));
    errorSpy.mockRestore();
  });

  it("is safe to omit onOAuthRedirectFailed entirely (every other caller of this dialog)", async () => {
    mockSignInWithOAuth.mockResolvedValueOnce({ data: null, error: new Error("network down") });
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const user = userEvent.setup();

    render(<AuthenticationDialog open onComplete={jest.fn()} />);

    // Must not throw for lack of the optional callback.
    await user.click(screen.getByRole("button", { name: /continue with google/i }));
    await waitFor(() =>
      expect(screen.getByText(/google authentication failed/i)).toBeInTheDocument()
    );
    expect(errorSpy).toHaveBeenCalledWith("Error signing in with Google:", expect.any(Error));
    errorSpy.mockRestore();
  });
});
