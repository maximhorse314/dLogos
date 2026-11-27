import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * The App Router OAuth callbacks: the sign-in each one asks for (`useAuth`, or
 * `linkXAccount` for the settings link), the pending-vote resume and the
 * destinations. The sign-in captures run on the server (`app/_shared/auth/actions.ts`).
 * Navigation is `leaveCallback` (a full navigation), mocked here; `takeReturnTo` /
 * `withAuthParam` stay real.
 */

const leaveCallback = jest.fn();
jest.mock("../../_lib/returnTo", () => ({
  ...jest.requireActual("../../_lib/returnTo"),
  leaveCallback: (...args: unknown[]) => leaveCallback(...args),
}));

const getSession = jest.fn();
const supabaseClient = {
  storage: { from: () => ({ list: jest.fn().mockResolvedValue({ data: [{ name: "exists" }], error: null }) }) },
};
jest.mock("@/services/frontendAuthService", () => ({
  frontendAuthService: { getSession: () => getSession(), getClient: () => supabaseClient },
}));
jest.mock("@/lib/storage/avatarUpload", () => ({ uploadAvatar: jest.fn().mockResolvedValue({ publicUrl: "https://cdn.test/a.png", error: null }) }));

const authenticate = jest.fn();
jest.mock("@/hooks/useAuth", () => ({ __esModule: true, default: () => ({ authenticate, error: null }) }));
const linkXAccount = jest.fn();
jest.mock("@/app/_shared/auth/actions", () => ({ linkXAccount: (...a: unknown[]) => linkXAccount(...a) }));

jest.mock("@/utils/authEvents", () => ({ dispatchAuthStateChange: jest.fn() }));
let userInfo: { id: string; email?: string } | null = null;
const saveUserInfo = jest.fn();
jest.mock("@/utils/userStorage", () => ({ getUserInfo: () => userInfo, saveUserInfo: (...a: unknown[]) => saveUserInfo(...a) }));
let isNew = false;
jest.mock("@/utils/auth", () => ({ isUserNew: () => isNew }));

const getPendingSign = jest.fn();
const clearPendingSign = jest.fn();
jest.mock("@/utils/pendingNominationSign", () => ({
  getPendingSign: () => getPendingSign(),
  clearPendingSign: () => clearPendingSign(),
}));
const setPendingPostSignEngage = jest.fn();
jest.mock("@/utils/pendingPostSignEngage", () => ({
  setPendingPostSignEngage: (...a: unknown[]) => setPendingPostSignEngage(...a),
}));
const postPendingNominationSignature = jest.fn().mockResolvedValue(undefined);
jest.mock("@/utils/postPendingNominationSignature", () => ({
  postPendingNominationSignature: (...a: unknown[]) => postPendingNominationSignature(...a),
}));

import { GoogleCallback, __resetGoogleCallbackGuardForTests } from "../GoogleCallback";
import { XCallback, __resetXCallbackGuardForTests } from "../XCallback";
import { LinkXCallback, __resetLinkXCallbackGuardForTests } from "../LinkXCallback";

const PENDING = {
  podcastId: "11111111-1111-1111-1111-111111111111",
  xHandle: "elonmusk",
  isPublic: true,
  comment: null,
  returnTo: "/podcasts/test/guests/elonmusk",
  expiresAt: Date.now() + 60000,
};

const session = (user: Record<string, unknown>) => ({ data: { session: { user, access_token: "supabase-token" } }, error: null });
const googleUser = { id: "u1", email: "elon@gmail.com", user_metadata: { full_name: "Elon Musk" } };
const xUser = (email?: string) => ({
  id: "u2",
  email,
  user_metadata: { user_name: "ElonMusk", name: "Elon Musk", avatar_url: "https://pbs.twimg.com/a_normal.jpg" },
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  localStorage.clear();
  getPendingSign.mockReturnValue(null);
  authenticate.mockResolvedValue({ id: "profile-1", had_x_handle: false });
  linkXAccount.mockResolvedValue({ success: true, data: { profile: { id: "profile-9", x_handle: "@elonmusk", image_url: null, created_at: null } }, message: "X account linked.", error: null });
  userInfo = null;
  isNew = false;
  __resetGoogleCallbackGuardForTests();
  __resetXCallbackGuardForTests();
  __resetLinkXCallbackGuardForTests();
});

describe("GoogleCallback", () => {
  it("deep-logs in and returns an existing user to returnTo untouched", async () => {
    getSession.mockResolvedValue(session(googleUser));
    localStorage.setItem("returnTo", "/podcasts/jre#top");
    render(<GoogleCallback />);
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledWith("/podcasts/jre#top"));
    expect(authenticate).toHaveBeenCalledWith(
      expect.objectContaining({ action: "deep_login_google", email: "elon@gmail.com", first_name: "Elon", last_name: "Musk" }),
    );
    expect(localStorage.getItem("returnTo")).toBeNull();
  });

  it("asks a new user's landing page for onboarding (?auth=google)", async () => {
    isNew = true;
    getSession.mockResolvedValue(session(googleUser));
    localStorage.setItem("returnTo", "/nominate?step=2");
    render(<GoogleCallback />);
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledWith("/nominate?step=2&auth=google"));
  });

  it("resumes a pending vote and returns to its page", async () => {
    getSession.mockResolvedValue(session(googleUser));
    getPendingSign.mockReturnValue(PENDING);
    render(<GoogleCallback />);
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledWith(PENDING.returnTo));
    expect(postPendingNominationSignature).toHaveBeenCalledWith(PENDING, {
      first_name: "Elon",
      last_name: "Musk",
    });
    expect(clearPendingSign).toHaveBeenCalled();
    expect(setPendingPostSignEngage).toHaveBeenCalledWith({ podcastId: PENDING.podcastId, xHandle: "elonmusk" });
  });

  it("owes a new user onboarding on the pending vote's page too", async () => {
    isNew = true;
    getSession.mockResolvedValue(session(googleUser));
    getPendingSign.mockReturnValue(PENDING);
    render(<GoogleCallback />);
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledWith(`${PENDING.returnTo}?auth=google`));
    expect(postPendingNominationSignature).toHaveBeenCalled();
  });

  it("runs once per page load, however many instances mount", async () => {
    getSession.mockResolvedValue(session(googleUser));
    localStorage.setItem("returnTo", "/nominate");
    render(<GoogleCallback />);
    render(<GoogleCallback />);
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(leaveCallback).toHaveBeenCalledTimes(1);
    expect(leaveCallback).toHaveBeenCalledWith("/nominate");
    expect(authenticate).toHaveBeenCalledTimes(1);
  });

  it("shows the Pages error screen when there is no session", async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: null });
    render(<GoogleCallback />);
    expect(await screen.findByText("Google Sign-In Error")).toBeInTheDocument();
    expect(screen.getByText("No session found after Google authentication")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Return to Home"));
    expect(leaveCallback).toHaveBeenCalledWith("/");
  });
});

describe("XCallback", () => {
  it("adds ?auth=x for a first X sign-in", async () => {
    getSession.mockResolvedValue(session(xUser("elon@x.com")));
    localStorage.setItem("returnTo", "/explore");
    render(<XCallback />);
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledWith("/explore?auth=x"));
    expect(authenticate).toHaveBeenCalledWith(
      expect.objectContaining({ action: "deep_login_x", x_handle: "@elonmusk", email: "elon@x.com" }),
    );
  });

  it("skips ?auth=x when the profile already had an X handle, and goes deep from a shallow session", async () => {
    authenticate.mockResolvedValue({ id: "shallow-1", had_x_handle: true });
    userInfo = { id: "shallow-1" };
    getSession.mockResolvedValue(session(xUser("elon@x.com")));
    render(<XCallback />);
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledWith("/"));
    expect(authenticate).toHaveBeenCalledWith(expect.objectContaining({ action: "shallow_to_deep_x", id: "shallow-1" }));
  });

  it("resumes a pending vote with ?auth=x for a first X sign-in, untouched for a known X profile", async () => {
    getSession.mockResolvedValue(session(xUser("elon@x.com")));
    getPendingSign.mockReturnValue(PENDING);
    render(<XCallback />);
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledWith(`${PENDING.returnTo}?auth=x`));

    leaveCallback.mockClear();
    __resetXCallbackGuardForTests();
    authenticate.mockResolvedValue({ id: "profile-1", had_x_handle: true });
    render(<XCallback />);
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledWith(PENDING.returnTo));
  });

  it("X shared no email, a shallow session going deep: the pending vote resumes at once, as the account's vote", async () => {
    userInfo = { id: "shallow-1", email: "elon@example.com" };
    getSession.mockResolvedValue(session(xUser(undefined)));
    getPendingSign.mockReturnValue(PENDING);
    render(<XCallback />);
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledWith(`${PENDING.returnTo}?auth=x`));
    expect(authenticate).toHaveBeenCalledWith(expect.objectContaining({ action: "shallow_to_deep_x", email: "elon@example.com" }));
    expect(postPendingNominationSignature).toHaveBeenCalledWith(PENDING, { first_name: "Elon", last_name: "Musk" });
    expect(screen.queryByPlaceholderText("you@example.com")).not.toBeInTheDocument();
    expect(clearPendingSign).toHaveBeenCalled();
  });

  it("a vote the email step cannot cast says why and keeps the pending vote (never dropped silently)", async () => {
    getSession.mockResolvedValue(session(xUser(undefined)));
    getPendingSign.mockReturnValue(PENDING);
    postPendingNominationSignature.mockRejectedValueOnce(new Error("Sign in to vote."));
    render(<XCallback />);
    const input = await screen.findByPlaceholderText("you@example.com");
    fireEvent.change(input, { target: { value: "elon@example.com" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    expect(await screen.findByText("Sign in to vote.")).toBeInTheDocument();
    expect(clearPendingSign).not.toHaveBeenCalled();
    expect(leaveCallback).not.toHaveBeenCalled();
  });

  it("asks for an email when the session has none, then completes the pending vote", async () => {
    getSession.mockResolvedValue(session(xUser(undefined)));
    getPendingSign.mockReturnValue(PENDING);
    render(<XCallback />);
    const input = await screen.findByPlaceholderText("you@example.com");
    expect(leaveCallback).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "nope" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: " elon@example.com " } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    // A first X sign-in: owed onboarding on the vote's page.
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledWith(`${PENDING.returnTo}?auth=x`));
    expect(postPendingNominationSignature).toHaveBeenCalledWith(PENDING, {
      first_name: "Elon",
      last_name: "Musk",
    });
    expect(clearPendingSign).toHaveBeenCalled();
  });

  it("shows the error screen when authentication fails", async () => {
    authenticate.mockResolvedValue(null);
    getSession.mockResolvedValue(session(xUser("elon@x.com")));
    render(<XCallback />);
    expect(await screen.findByText("Failed to authenticate with Twitter account")).toBeInTheDocument();
    expect(leaveCallback).not.toHaveBeenCalled();
  });
});

describe("LinkXCallback", () => {
  it("refuses without a signed-in user", async () => {
    render(<LinkXCallback />);
    expect(await screen.findByText("Twitter Linking Error")).toBeInTheDocument();
    expect(screen.getByText(/You must be logged in to link a Twitter account/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Return to Profile"));
    expect(leaveCallback).toHaveBeenCalledWith("/home", "push");
    expect(getSession).not.toHaveBeenCalled();
  });

  it("links with the Supabase session token, stores the answered profile, and returns with ?auth=x (default /home)", async () => {
    userInfo = { id: "profile-9" };
    getSession.mockResolvedValue(session(xUser("elon@x.com")));
    render(<LinkXCallback />);
    await waitFor(() => expect(leaveCallback).toHaveBeenCalledWith("/home?auth=x"));
    expect(linkXAccount).toHaveBeenCalledWith("supabase-token", expect.objectContaining({ image_url: expect.any(String) }));
    expect(saveUserInfo).toHaveBeenCalledWith(expect.objectContaining({ id: "profile-9", x_handle: "@elonmusk" }));
  });

  it("shows the server's refusal and stays put", async () => {
    userInfo = { id: "profile-9" };
    getSession.mockResolvedValue(session(xUser("elon@x.com")));
    linkXAccount.mockResolvedValueOnce({ success: false, data: null, message: "This X account is already linked to a different email address.", error: "x_already_linked" });
    render(<LinkXCallback />);
    expect(await screen.findByText("This X account is already linked to a different email address.")).toBeInTheDocument();
    expect(leaveCallback).not.toHaveBeenCalled();
  });
});
