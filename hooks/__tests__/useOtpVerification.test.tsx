import { act, renderHook } from "@testing-library/react";
import { AUTH_ACTIONS } from "@/constants";
import { useOtpVerification } from "@/hooks/useOtpVerification";

const mockRequestCode = jest.fn();
const mockVerifyOtp = jest.fn();
const mockAuthenticate = jest.fn();

jest.mock("@/services/frontendAuthService", () => ({
  frontendAuthService: {
    getClient: () => ({
      auth: {
        verifyOtp: (...args: unknown[]) => mockVerifyOtp(...args),
      },
    }),
  },
}));
// The code is requested from the server (Supabase mints it, services/auth sends it).
jest.mock("@/app/_shared/auth/actions", () => ({ requestEmailSignInCode: (...args: unknown[]) => mockRequestCode(...args) }));
jest.mock("@/hooks/useAuth", () => ({
  __esModule: true,
  default: () => ({ authenticate: mockAuthenticate }),
}));
jest.mock("@/utils/auth", () => ({ isUserNew: () => false }));

beforeEach(() => {
  jest.clearAllMocks();
  mockRequestCode.mockResolvedValue({ success: true, data: { code_sent: true, email: "jane@example.com" }, message: "We sent you a code.", error: null });
  mockVerifyOtp.mockResolvedValue({
    data: {
      user: {
        id: "supabase-user-1",
        user_metadata: { first_name: "Jane", last_name: "Doe" },
      },
    },
    error: null,
  });
  mockAuthenticate.mockResolvedValue({ id: "profile-1" });
});

describe("useOtpVerification", () => {
  it("asks the server for the code, with the typed names", async () => {
    const { result } = renderHook(() =>
      useOtpVerification({
        email: "jane@example.com",
        userMetadata: { first_name: "Jane", last_name: "Doe" },
      })
    );

    await act(async () => result.current.requestOtp());

    expect(mockRequestCode).toHaveBeenCalledWith({ email: "jane@example.com", first_name: "Jane", last_name: "Doe" });
    expect(result.current.showOtpInput).toBe(true);
  });

  it("shows the send failure's sentence and stays on the email step", async () => {
    const wait = "For security purposes, you can only request a new email once every 60 seconds. Please wait a moment and try again.";
    mockRequestCode.mockResolvedValue({ success: false, data: null, message: wait, error: "rate_limited" });
    const { result } = renderHook(() => useOtpVerification({ email: "jane@example.com" }));

    await act(async () => result.current.requestOtp());

    expect(result.current.error).toBe(wait);
    expect(result.current.showOtpInput).toBe(false);
  });

  it("opens on the code step when the code was already sent, and sends nothing", () => {
    const { result } = renderHook(() => useOtpVerification({ email: "jane@example.com", codeSent: true }));
    expect(result.current.showOtpInput).toBe(true);
    expect(mockRequestCode).not.toHaveBeenCalled();
  });

  it("deep-links the verified Supabase user to the profile", async () => {
    const { result } = renderHook(() =>
      useOtpVerification({ email: "jane@example.com" })
    );

    await act(async () => result.current.verifyOtp("123456"));

    expect(mockVerifyOtp).toHaveBeenCalledWith({
      email: "jane@example.com",
      token: "123456",
      type: "email",
    });
    expect(mockAuthenticate).toHaveBeenCalledWith({
      action: AUTH_ACTIONS.DEEP_LOGIN_EMAIL,
      email: "jane@example.com",
      supabase_user_id: "supabase-user-1",
      first_name: "Jane",
      last_name: "Doe",
    });
  });

  it("keeps the verification error visible and does not authenticate", async () => {
    mockVerifyOtp.mockResolvedValue({ data: null, error: new Error("Code expired") });
    const { result } = renderHook(() =>
      useOtpVerification({ email: "jane@example.com" })
    );

    await act(async () => result.current.verifyOtp("123456"));

    expect(result.current.error).toBe("Code expired");
    expect(mockAuthenticate).not.toHaveBeenCalled();
  });
});
