import "@testing-library/jest-dom";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";

// Supabase / auth shims (same pattern as NominationSignForm.vote.test.tsx).
jest.mock("@/services/frontendAuthService", () => ({
  frontendAuthService: { getAuthorizedClient: jest.fn() },
}));
jest.mock("@/services/profileService", () => ({ profileService: {} }));
jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn().mockResolvedValue("token") }));
jest.mock("@/utils/userStorage", () => ({ updateUserInfo: jest.fn() }));
// The sign-in Server Actions (server-only modules) behind the email-only sign-in.
jest.mock("@/app/_shared/auth/actions", () => ({ signInWithEmailOnly: jest.fn() }));
jest.mock("sonner", () => ({ toast: { warning: jest.fn() } }));

const linkTwitter = jest.fn();
jest.mock("@/hooks/useTwitter", () => ({
  useTwitter: () => ({ linkTwitter, unlinkTwitter: jest.fn(), isLoading: false }),
}));

const signInWithGoogle = jest.fn();
jest.mock("@/hooks/useGoogle", () => ({
  useGoogle: () => ({ signInWithGoogle, isLoading: false }),
}));

const setPendingSign = jest.fn();
jest.mock("@/utils/pendingNominationSign", () => ({
  setPendingSign: (...args: unknown[]) => setPendingSign(...args),
}));

import { NominationSignForm } from "../NominationSignForm";
import { NOMINATION_RAIL_COPY } from "../nominationPledgeCopy";

const baseProps = {
  podcastId: "11111111-1111-1111-1111-111111111111",
  xHandle: "@elonmusk",
  speakerName: "Elon Musk",
  signatureCount: 10,
  onSignSuccess: jest.fn(),
};

// The icon-only chips use explicit labels from the registered surface-copy module.
const X_BUTTON_NAME = new RegExp(`^${NOMINATION_RAIL_COPY.voteWithX}$`, "i");
const GOOGLE_BUTTON_NAME = new RegExp(`^${NOMINATION_RAIL_COPY.voteWithGoogle}$`, "i");

function Wrapper({ children }: { children: React.ReactNode }) {
  return <TooltipProvider>{children}</TooltipProvider>;
}

beforeEach(() => {
  linkTwitter.mockReset();
  signInWithGoogle.mockReset();
  setPendingSign.mockReset();
  // jsdom's window.location is a non-configurable accessor; mutate via the
  // History API instead, which jsdom supports natively.
  window.history.pushState({}, "", "/podcasts/test/guests/elonmusk?ref=abc");
});

describe("NominationSignForm - the vote row's OAuth chips", () => {
  it("renders both the X and Google CTAs when the user is signed out", () => {
    render(<NominationSignForm {...baseProps} isSignedIn={false} />, { wrapper: Wrapper });
    expect(screen.getByRole("button", { name: X_BUTTON_NAME })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: GOOGLE_BUTTON_NAME })).toBeInTheDocument();
  });

  it("does NOT render the CTAs when the user is signed in", () => {
    render(<NominationSignForm {...baseProps} isSignedIn={true} />, { wrapper: Wrapper });
    expect(screen.queryByRole("button", { name: X_BUTTON_NAME })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: GOOGLE_BUTTON_NAME })).not.toBeInTheDocument();
  });

  it("does NOT render the CTAs when the user has already signed", () => {
    render(
      <NominationSignForm {...baseProps} isSignedIn={false} hasSigned={true} />,
      { wrapper: Wrapper }
    );
    expect(screen.queryByRole("button", { name: X_BUTTON_NAME })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: GOOGLE_BUTTON_NAME })).not.toBeInTheDocument();
  });

  it("on X click: writes pendingNominationSign and calls linkTwitter", () => {
    render(<NominationSignForm {...baseProps} isSignedIn={false} />, { wrapper: Wrapper });

    fireEvent.click(screen.getByRole("button", { name: X_BUTTON_NAME }));

    expect(setPendingSign).toHaveBeenCalledWith({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "elonmusk",
      isPublic: true,
      comment: null,
      returnTo: "/podcasts/test/guests/elonmusk?ref=abc",
    });
    expect(linkTwitter).toHaveBeenCalledWith({
      redirectCallback: "signin-with-x-callback",
    });
    expect(signInWithGoogle).not.toHaveBeenCalled();
  });

  it("on Google click: writes pendingNominationSign and calls signInWithGoogle", () => {
    render(<NominationSignForm {...baseProps} isSignedIn={false} />, { wrapper: Wrapper });

    fireEvent.click(screen.getByRole("button", { name: GOOGLE_BUTTON_NAME }));

    expect(setPendingSign).toHaveBeenCalledWith({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "elonmusk",
      isPublic: true,
      comment: null,
      returnTo: "/podcasts/test/guests/elonmusk?ref=abc",
    });
    expect(signInWithGoogle).toHaveBeenCalledTimes(1);
    expect(linkTwitter).not.toHaveBeenCalled();
  });
});
