import { act, fireEvent, render, screen } from "@testing-library/react";
import { SignInDialog } from "../SignInDialog";

/**
 * The App Router sign-in dialog. The auth hooks are the shared implementation
 * (tested with the hooks); these pin what the dialog adds: which step shows,
 * what reaches the hooks, the onboarding request, the OAuth callbacks, and the
 * modal behaviour.
 */

type OtpOptions = { email: string; codeSent?: boolean; onSuccess?: (result?: { isNewUser?: boolean }) => void };

const otp = {
  isLoading: false,
  error: null as string | null,
  showOtpInput: false,
  requestOtp: jest.fn(),
  verifyOtp: jest.fn(),
  resetOtpState: jest.fn(),
  options: null as OtpOptions | null,
};
const linkTwitter = jest.fn();
const signInWithGoogle = jest.fn();
let lastMethod: string | null = null;

jest.mock("@/hooks/useOtpVerification", () => ({
  useOtpVerification: (options: OtpOptions) => {
    otp.options = options;
    return otp;
  },
}));
jest.mock("@/hooks/useTwitter", () => ({ useTwitter: () => ({ linkTwitter, isLoading: false }) }));
jest.mock("@/hooks/useGoogle", () => ({ useGoogle: () => ({ signInWithGoogle, isLoading: false }) }));
jest.mock("@/utils/auth/lastSignInMethod", () => ({ getLastSignInMethod: () => lastMethod }));
jest.mock("@/utils/userStorage", () => ({ getUserInfo: () => null }));
jest.mock("@/app/(app)/_components/shell/islands/LazyToaster", () => ({ LazyToaster: () => null }));
const requestOnboarding = jest.fn();
jest.mock("../../onboarding/trigger", () => ({ requestOnboarding: (m: string) => requestOnboarding(m) }));

function setup(props: Partial<React.ComponentProps<typeof SignInDialog>> = {}) {
  const onClose = jest.fn();
  const onSignedIn = jest.fn();
  const utils = render(<SignInDialog onClose={onClose} onSignedIn={onSignedIn} {...props} />);
  return { onClose, onSignedIn, ...utils };
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(otp, { isLoading: false, error: null, showOtpInput: false, options: null });
  lastMethod = null;
});

describe("SignInDialog", () => {
  it("shows the default copy, or the caller's", () => {
    const { unmount } = setup();
    expect(screen.getByRole("dialog", { name: "Sign in to dLogos." })).toBeInTheDocument();
    unmount();
    setup({ title: "Sign in to vote", description: "Your vote is ready." });
    expect(screen.getByRole("dialog", { name: "Sign in to vote" })).toBeInTheDocument();
    expect(screen.getByText("Your vote is ready.")).toBeInTheDocument();
  });

  it("asks for an email before sending a code, then sends it for the trimmed address", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /Continue with email/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your email to continue.");
    expect(otp.requestOtp).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "  fan@example.com " } });
    fireEvent.click(screen.getByRole("button", { name: /Continue with email/ }));
    expect(otp.requestOtp).toHaveBeenCalledTimes(1);
    expect(otp.options?.email).toBe("fan@example.com");
  });

  it("opens on the code step for an email-only sign-in that found an account, sending nothing itself", () => {
    otp.showOtpInput = true;
    setup({ codeSentTo: "owner@example.com" });
    expect(otp.options).toMatchObject({ email: "owner@example.com", codeSent: true });
    expect(screen.getByRole("heading", { name: "Check your email." })).toBeInTheDocument();
    expect(screen.getByText("This email has an account. We sent a six digit code to owner@example.com.")).toBeInTheDocument();
    expect(otp.requestOtp).not.toHaveBeenCalled();
  });

  it("keeps its email submit from reaching a form it is rendered inside", () => {
    const hostSubmit = jest.fn();
    render(
      <form onSubmit={hostSubmit}>
        <SignInDialog onClose={jest.fn()} onSignedIn={jest.fn()} />
      </form>,
    );
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "fan@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue with email/ }));
    expect(otp.requestOtp).toHaveBeenCalledTimes(1);
    expect(hostSubmit).not.toHaveBeenCalled();
  });

  it("takes the code in six boxes and verifies once they're full", () => {
    otp.showOtpInput = true;
    setup();
    expect(screen.getByRole("heading", { name: "Check your email." })).toBeInTheDocument();
    "12345".split("").forEach((digit, i) => fireEvent.change(screen.getByLabelText(`Digit ${i + 1}`), { target: { value: digit } }));
    expect(otp.verifyOtp).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Digit 6"), { target: { value: "6" } });
    expect(otp.verifyOtp).toHaveBeenCalledWith("123456");
  });

  it("asks for onboarding for a new email account before handing back", () => {
    const { onSignedIn } = setup();
    act(() => otp.options?.onSuccess?.({ isNewUser: true }));
    expect(requestOnboarding).toHaveBeenCalledWith("email");
    expect(onSignedIn).toHaveBeenCalledTimes(1);
  });

  it("doesn't for a returning account", () => {
    const { onSignedIn } = setup();
    act(() => otp.options?.onSuccess?.({ isNewUser: false }));
    expect(requestOnboarding).not.toHaveBeenCalled();
    expect(onSignedIn).toHaveBeenCalledTimes(1);
  });

  it("lists X above Google, as the production sheet does", () => {
    setup();
    const providers = screen.getAllByRole("button", { name: /Continue with (X|Google)/ }).map((b) => b.textContent);
    expect(providers).toEqual(["Continue with X", "Continue with Google"]);
  });

  it("runs the OAuth callbacks around a redirect that never left", async () => {
    signInWithGoogle.mockResolvedValue(false);
    const onBeforeOAuthRedirect = jest.fn();
    const onOAuthRedirectFailed = jest.fn();
    setup({ onBeforeOAuthRedirect, onOAuthRedirectFailed });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Continue with Google/ })));
    expect(onBeforeOAuthRedirect).toHaveBeenCalledTimes(1);
    expect(onOAuthRedirectFailed).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Google sign in failed.");
  });

  it("starts X through the sign-in callback and keeps quiet when the redirect goes", async () => {
    linkTwitter.mockResolvedValue(true);
    const onOAuthRedirectFailed = jest.fn();
    setup({ onOAuthRedirectFailed });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Continue with X/ })));
    expect(linkTwitter).toHaveBeenCalledWith({ redirectCallback: "signin-with-x-callback" });
    expect(onOAuthRedirectFailed).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("points at the method used last time", () => {
    lastMethod = "google";
    setup();
    expect(screen.getByRole("button", { name: /Continue with Google/ })).toHaveTextContent("Last used");
    expect(screen.getByRole("button", { name: /Continue with X/ })).not.toHaveTextContent("Last used");
  });

  it("closes on Escape (and only itself) and on the backdrop, not on a click inside the sheet", () => {
    const { onClose } = setup();
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
    const behind = jest.fn();
    window.addEventListener("keydown", behind);
    fireEvent.keyDown(document.body, { key: "Escape" });
    window.removeEventListener("keydown", behind);
    expect(onClose).toHaveBeenCalledTimes(2);
    // Escape closes the sheet only, not what opened it.
    expect(behind).not.toHaveBeenCalled();
  });

  it("keeps the code step open on a backdrop tap, still closing on Escape and the close button", () => {
    otp.showOtpInput = true;
    const { onClose } = setup();
    fireEvent.mouseDown(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Close sign in" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("takes the page out of reach while open and gives it back on close", () => {
    const page = document.createElement("main");
    document.body.appendChild(page);
    const { unmount } = setup();
    expect(page).toHaveAttribute("inert");
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(page).not.toHaveAttribute("inert");
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.body.style.overflow).toBe("");
    page.remove();
  });

  it("puts back whatever scroll values were there before it opened", () => {
    document.documentElement.style.overflow = "auto";
    document.body.style.overflow = "scroll";
    const { unmount } = setup();
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.documentElement.style.overflow).toBe("auto");
    expect(document.body.style.overflow).toBe("scroll");
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
  });

  it("leaves a host's lock in place when it closes on top of one (sign in from search)", () => {
    // What the search overlay does before it opens this dialog.
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const { unmount } = setup();
    unmount();
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.body.style.overflow).toBe("hidden");
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
  });
});
