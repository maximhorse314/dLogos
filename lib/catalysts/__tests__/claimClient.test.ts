const signInWithOAuth = jest.fn();
jest.mock("@/services/frontendAuthService", () => ({
  frontendAuthService: { getClient: () => ({ auth: { signInWithOAuth } }) },
}));
import { CatalystClaimError, startXClaim, startXLink } from "../claimClient";

beforeEach(() => {
  signInWithOAuth.mockReset().mockResolvedValue({ error: null });
  localStorage.clear();
});

describe("leaving for X from an invite", () => {
  it("signs in with X through the sign-in callback, back to the invite link", async () => {
    await startXClaim("/c/noraquinn?claim");
    expect(localStorage.getItem("returnTo")).toBe("/c/noraquinn?claim");
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "twitter",
      options: { redirectTo: `${window.location.origin}/auth/signin-with-x-callback` },
    });
  });

  it("links X to the signed-in account through the settings' connect-X callback", async () => {
    await startXLink("/c/noraquinn?claim");
    expect(localStorage.getItem("returnTo")).toBe("/c/noraquinn?claim");
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "twitter",
      options: { redirectTo: `${window.location.origin}/auth/link-x-callback` },
    });
  });

  it("says so when X can't be reached", async () => {
    signInWithOAuth.mockResolvedValue({ error: new Error("down") });
    await expect(startXLink("/c/noraquinn?claim")).rejects.toBeInstanceOf(CatalystClaimError);
  });
});
