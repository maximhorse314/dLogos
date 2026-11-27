import "@testing-library/jest-dom";
import React from "react";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";

// Mock modules that initialize Supabase at load time.
jest.mock("@/services/frontendAuthService", () => ({
  // `getClient` is what `useGoogle` calls DURING RENDER, so the suite could not mount the
  // form at all without it — the mock had only `getAuthorizedClient` and the component grew
  // a Google button after this file was written.
  frontendAuthService: { getAuthorizedClient: jest.fn(), getClient: jest.fn() },
}));
jest.mock("@/services/profileService", () => ({
  profileService: {},
}));
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: jest.fn().mockResolvedValue("token"),
}));
jest.mock("@/utils/userStorage", () => ({
  updateUserInfo: jest.fn(),
}));
jest.mock("@/hooks/useTwitter", () => ({
  useTwitter: () => ({ linkTwitter: jest.fn(), unlinkTwitter: jest.fn(), isLoading: false }),
}));
jest.mock("@/utils/pendingNominationSign", () => ({
  setPendingSign: jest.fn(),
}));
// The sign-in Server Actions (server-only modules) behind the email-only sign-in.
jest.mock("@/app/_shared/auth/actions", () => ({ signInWithEmailOnly: jest.fn() }));

import { NominationSignForm } from "../NominationSignForm";

const toastWarning = jest.fn();
jest.mock("sonner", () => ({ toast: { warning: (...args: unknown[]) => toastWarning(...args) } }));

const baseProps = {
  podcastId: "p1",
  xHandle: "@guest",
  speakerName: "Guest Name",
  signatureCount: 10,
  onSignSuccess: jest.fn(),
};

function Wrapper({ children }: { children: React.ReactNode }) {
  return <TooltipProvider>{children}</TooltipProvider>;
}

beforeEach(() => toastWarning.mockReset());

it("warns via sonner and does not call onQuickVoteWithCredentials when fields are empty", () => {
  const onQuickVoteWithCredentials = jest.fn();
  render(
    <NominationSignForm
      {...baseProps}
      isSignedIn={false}
      onQuickVoteWithCredentials={onQuickVoteWithCredentials}
    />,
    { wrapper: Wrapper }
  );

  // Click the "Vote" submit button (not the "About votes" info hint).
  fireEvent.click(screen.getByRole("button", { name: /^vote$/i }));

  expect(onQuickVoteWithCredentials).not.toHaveBeenCalled();
  expect(toastWarning).toHaveBeenCalledWith(
    expect.stringMatching(/fill in your name and email/i)
  );
  // Inline validation shows red error text (existing behavior from validateForm).
  expect(screen.getByText(/please enter your first name/i)).toBeInTheDocument();
});

it("calls onQuickVoteWithCredentials when fields are valid", async () => {
  const onQuickVoteWithCredentials = jest.fn();
  render(
    <NominationSignForm
      {...baseProps}
      isSignedIn={false}
      onQuickVoteWithCredentials={onQuickVoteWithCredentials}
    />,
    { wrapper: Wrapper }
  );

  fireEvent.change(screen.getByLabelText(/^first name$/i), { target: { value: "Jane" } });
  fireEvent.change(screen.getByLabelText(/^last name$/i), { target: { value: "Doe" } });
  fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: "j@x.com" } });
  fireEvent.click(screen.getByRole("button", { name: /^vote$/i }));

  expect(toastWarning).not.toHaveBeenCalled();
  expect(onQuickVoteWithCredentials).toHaveBeenCalledWith({
    firstName: "Jane",
    lastName: "Doe",
    email: "j@x.com",
  });
  // The press releases its working state once the adapter resolves: inside act.
  await act(async () => {});
});


/**
 * ONE CLICK, SIGNED OUT (founder ruling, 2026-08-19).
 *
 * The repro: signed out on the rail card, fill name and email, press Vote. The card
 * "glitched for a sec", the fields were replaced by the identity pill, and Vote had to be
 * pressed a SECOND time to move forward.
 *
 * Measured before fixing, with a page-shaped adapter (mint, then open the flow): the adapter
 * WAS called on the first press and the flow DID open when the mint resolved. Nothing was
 * structurally eaten. What was wrong is everything the fan could see -- for the whole
 * `/api/v2/auth` round trip the button read "Vote" and stayed enabled, and the moment the
 * mint landed the card swapped the fields for the pill. A control that sits idle while the
 * card rearranges itself reads as a click that missed, so people press again.
 *
 * These tests pin the visible contract, because that is where the bug lived.
 */
describe("the signed-out Vote press", () => {
  const identifiedProps = {
    isSignedIn: true,
    userFirstName: "Jane",
    userLastName: "Doe",
    userEmail: "j@x.com",
    userId: "u1",
  };

  function fillFields() {
    fireEvent.change(screen.getByLabelText(/^first name$/i), { target: { value: "Jane" } });
    fireEvent.change(screen.getByLabelText(/^last name$/i), { target: { value: "Doe" } });
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: "j@x.com" } });
  }

  /*
   * The card's own CTA, by its class rather than by its label: the label is the thing under
   * test (it becomes "Voting...") and an accessible-name query cannot follow it without also
   * matching the neighbouring "About votes" hint.
   */
  function voteButton() {
    return document.querySelector("button.nom-cta") as HTMLButtonElement;
  }

  /** A page-shaped adapter: mint (held open), then advance. */
  function pageAdapter() {
    const advance = jest.fn();
    let release: () => void = () => {};
    const minted = new Promise<void>((resolve) => { release = resolve; });
    const adapter = jest.fn(async () => {
      await minted;
      advance();
    });
    return { adapter, advance, release: () => release() };
  }

  it("carries mint and advance through a single press", async () => {
    const { adapter, advance, release } = pageAdapter();
    render(
      <NominationSignForm {...baseProps} isSignedIn={false} onQuickVoteWithCredentials={adapter} />,
      { wrapper: Wrapper }
    );
    fillFields();
    fireEvent.click(voteButton());

    expect(adapter).toHaveBeenCalledTimes(1);
    await act(async () => { release(); });

    // The advance belongs to the press that started it, not to a second one.
    expect(advance).toHaveBeenCalledTimes(1);
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it("shows its working state for the whole chain, not just the moment of the press", async () => {
    const { adapter, release } = pageAdapter();
    render(
      <NominationSignForm {...baseProps} isSignedIn={false} onQuickVoteWithCredentials={adapter} />,
      { wrapper: Wrapper }
    );
    fillFields();
    fireEvent.click(voteButton());

    // This is the assertion that fails on the pre-fix code: the button read "Vote", enabled,
    // for the entire mint.
    expect(voteButton()).toBeDisabled();
    expect(voteButton()).toHaveTextContent(/voting/i);

    await act(async () => { release(); });
    await waitFor(() => expect(voteButton()).not.toBeDisabled());
  });

  it("does not restructure the card under the cursor while the press is in flight", async () => {
    const { adapter, release } = pageAdapter();
    const { rerender } = render(
      <NominationSignForm {...baseProps} isSignedIn={false} onQuickVoteWithCredentials={adapter} />,
      { wrapper: Wrapper }
    );
    fillFields();
    fireEvent.click(voteButton());

    // The mint writes userInfo, so the page re-renders this card with prefilled props while
    // the chain is still running. The fan must keep looking at the form they filled.
    /*
     * Bare, not re-wrapped: `render` was given `wrapper`, so RTL re-applies it. Wrapping a
     * second time by hand builds a different tree and REMOUNTS the form, which throws away
     * the in-flight state this test is about and would pass for the wrong reason.
     */
    rerender(
      <NominationSignForm {...baseProps} {...identifiedProps} onQuickVoteWithCredentials={adapter} />
    );
    expect(screen.getByLabelText(/^first name$/i)).toBeInTheDocument();

    await act(async () => { release(); });
    // Once it settles the identity state is correct and the fields are gone. One swap, after
    // the flow is up, rather than one mid-gesture.
    await waitFor(() => expect(screen.queryByLabelText(/^first name$/i)).not.toBeInTheDocument());
  });

  it("refuses a second press while the first is still running", async () => {
    const { adapter, advance, release } = pageAdapter();
    render(
      <NominationSignForm {...baseProps} isSignedIn={false} onQuickVoteWithCredentials={adapter} />,
      { wrapper: Wrapper }
    );
    fillFields();
    fireEvent.click(voteButton());
    fireEvent.click(voteButton());
    fireEvent.click(voteButton());

    // One mint, therefore one identity and one advance. The vote itself is written once
    // downstream at the flow's commit; what is pinned here is that this card cannot start
    // the chain twice.
    expect(adapter).toHaveBeenCalledTimes(1);
    await act(async () => { release(); });
    expect(advance).toHaveBeenCalledTimes(1);
  });

  it("releases the button when the adapter fails, rather than spinning forever", async () => {
    const adapter = jest.fn().mockRejectedValue(new Error("mint failed"));
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    render(
      <NominationSignForm {...baseProps} isSignedIn={false} onQuickVoteWithCredentials={adapter} />,
      { wrapper: Wrapper }
    );
    fillFields();
    await act(async () => { fireEvent.click(voteButton()); });

    await waitFor(() => expect(voteButton()).not.toBeDisabled());
    expect(screen.getByLabelText(/^first name$/i)).toBeInTheDocument();
    spy.mockRestore();
  });
});
