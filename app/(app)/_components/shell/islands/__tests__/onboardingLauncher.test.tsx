import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { openFavoritesPicker, openOnboardingAt, pendingOnboarding, rememberOnboarding, requestOnboarding } from "@/app/_shared/onboarding/trigger";

/**
 * `OnboardingLauncher` (mounted once by `AppShell`): when it opens the flow,
 * what it does to the URL and the tab's pending record, and what closing does.
 * The flow itself is the next/dynamic stub below: a "Done" button.
 */

let searchKey = 0;
jest.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  // A fresh object per URL, as Next hands the hook a new one per navigation.
  useSearchParams: () => ({ key: searchKey }),
}));

jest.mock("next/dynamic", () => () => {
  const Host = (props: { method: string | null; initialStep: unknown; purpose: string; onDone: () => void }) => (
    <div data-testid="onboarding" data-method={String(props.method)} data-step={String(props.initialStep)} data-purpose={props.purpose}>
      <button type="button" onClick={props.onDone}>
        Done
      </button>
    </div>
  );
  return Host;
});

let signedIn = true;
jest.mock("@/utils/userStorage", () => ({ getUserInfo: () => (signedIn ? { id: "u1" } : null) }));

import { OnboardingLauncher } from "../OnboardingLauncher";

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  signedIn = true;
  window.history.replaceState(null, "", "/podcasts/jre?tab=votes");
});

const open = () => screen.queryByTestId("onboarding");

describe("OnboardingLauncher", () => {
  it("stays closed, and ships no flow, for a returning visitor", () => {
    render(<OnboardingLauncher />);
    expect(open()).toBeNull();
    expect(window.location.search).toBe("?tab=votes");
  });

  it("opens over a page whose URL carries ?auth=, and records it for the tab", () => {
    window.history.replaceState(null, "", "/podcasts/jre?tab=votes&auth=email");
    render(<OnboardingLauncher />);
    expect(open()).toHaveAttribute("data-method", "email");
    expect(pendingOnboarding()).toBe("email");
  });

  it("opens on a podcast page too: no page is exempt", () => {
    window.history.replaceState(null, "", "/podcasts/jre?auth=google");
    render(<OnboardingLauncher />);
    expect(open()).toHaveAttribute("data-method", "google");
  });

  it("opens from the tab's pending record (Back out of the flow) and puts it on the URL", () => {
    rememberOnboarding("x");
    render(<OnboardingLauncher />);
    expect(open()).toHaveAttribute("data-method", "x");
    expect(window.location.search).toBe("?tab=votes&auth=x");
  });

  it("opens when a sign-in on this page asks", () => {
    render(<OnboardingLauncher />);
    expect(open()).toBeNull();
    act(() => requestOnboarding("email"));
    expect(open()).toHaveAttribute("data-method", "email");
    expect(window.location.search).toBe("?tab=votes&auth=email");
  });

  it("closing takes it off the URL and the tab, and leaves the fan on the page", () => {
    window.history.replaceState(null, "", "/podcasts/jre?tab=votes&auth=email");
    const { rerender } = render(<OnboardingLauncher />);
    fireEvent.click(screen.getByText("Done"));
    expect(open()).toBeNull();
    expect(window.location.pathname).toBe("/podcasts/jre");
    expect(window.location.search).toBe("?tab=votes");
    expect(pendingOnboarding()).toBeNull();
    // The next navigation does not bring it back.
    searchKey += 1;
    rerender(<OnboardingLauncher />);
    expect(open()).toBeNull();
  });

  it("opens once per account: after it was closed in one tab, another tab carrying ?auth= stays shut", () => {
    window.history.replaceState(null, "", "/podcasts/jre/guests/naval?auth=email");
    const first = render(<OnboardingLauncher />);
    fireEvent.click(screen.getByText("Done"));
    first.unmount();

    // The flow's own tab, later: its exit still carries the param.
    sessionStorage.clear();
    window.history.replaceState(null, "", "/?auth=email");
    render(<OnboardingLauncher />);
    expect(open()).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("does nothing without a session, and drops the stray param", () => {
    signedIn = false;
    window.history.replaceState(null, "", "/?auth=email");
    rememberOnboarding("email");
    render(<OnboardingLauncher />);
    expect(open()).toBeNull();
    expect(window.location.search).toBe("");
    expect(pendingOnboarding()).toBeNull();
  });

  it("opens at a step asked for before it was listening (a button that hydrated first)", () => {
    openOnboardingAt(2);
    render(<OnboardingLauncher />);
    expect(open()).toHaveAttribute("data-method", "null");
    expect(open()).toHaveAttribute("data-step", "2");
  });

  it("takes an early request once: closing does not reopen it", () => {
    openOnboardingAt(2);
    const { unmount } = render(<OnboardingLauncher />);
    fireEvent.click(screen.getByText("Done"));
    expect(open()).toBeNull();
    unmount();
    render(<OnboardingLauncher />);
    expect(open()).toBeNull();
  });

  it("opens at a step for openOnboardingAt (the favorites prompt, the sidebar)", () => {
    render(<OnboardingLauncher />);
    act(() => openOnboardingAt(2));
    expect(open()).toHaveAttribute("data-step", "2");
  });

  it("opens at a step for a bare open_onboarding_flow event: the whole onboarding", () => {
    render(<OnboardingLauncher />);
    act(() => {
      window.dispatchEvent(new CustomEvent("open_onboarding_flow", { detail: { step: 2 } }));
    });
    expect(open()).toHaveAttribute("data-method", "null");
    expect(open()).toHaveAttribute("data-step", "2");
    expect(open()).toHaveAttribute("data-purpose", "onboarding");
  });

  it("the sidebar's + opens just the favorites pickers, whether it is listening yet or not", () => {
    const first = render(<OnboardingLauncher />);
    act(() => openFavoritesPicker());
    expect(open()).toHaveAttribute("data-step", "2");
    expect(open()).toHaveAttribute("data-purpose", "favorites");
    first.unmount();
    openFavoritesPicker();
    render(<OnboardingLauncher />);
    expect(open()).toHaveAttribute("data-purpose", "favorites");
  });

  it("a sign-up still opens the whole onboarding", () => {
    window.history.replaceState(null, "", "/podcasts/jre?auth=email");
    render(<OnboardingLauncher />);
    expect(open()).toHaveAttribute("data-purpose", "onboarding");
    expect(open()).toHaveAttribute("data-step", "0");
  });
});
