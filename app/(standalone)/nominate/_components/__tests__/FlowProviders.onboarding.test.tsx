import "@testing-library/jest-dom";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { pendingOnboarding, rememberOnboarding, requestOnboarding } from "@/app/_shared/onboarding/trigger";

/**
 * The nominate flow never opens onboarding (it is `(standalone)`); it keeps a
 * sign-up's `?auth=` on its URL so every exit carries it (`CarryOnboarding`).
 */

const replace = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh: jest.fn() }),
  usePathname: () => "/nominate",
  useSearchParams: () => null,
}));
jest.mock("next-themes", () => ({ ThemeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("@/app/_shared/analytics/initPosthog", () => ({ initPosthog: () => undefined }));
jest.mock("@/app/_shared/lib/viewer/actions", () => ({ loadViewerAction: () => Promise.resolve({ signedIn: true }) }));

import { FlowProviders } from "../islands/FlowProviders";

const STEP = "/nominate?entry=quick&podcast=jre&guest=naval&step=comment&back=%2Fpodcasts%2Fjre";

beforeEach(() => {
  replace.mockClear();
  sessionStorage.clear();
  window.history.replaceState(null, "", STEP);
});

const mount = () =>
  render(
    <FlowProviders>
      <p>flow</p>
    </FlowProviders>,
  );

describe("nominate: carrying a sign-up's onboarding", () => {
  it("leaves a returning fan's URL alone", () => {
    mount();
    expect(screen.getByText("flow")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("puts a sign-up made in the flow on its URL, so the server redraws the exits with it", () => {
    mount();
    act(() => requestOnboarding("email"));
    expect(replace).toHaveBeenCalledWith(`${STEP}&auth=email`, { scroll: false });
  });

  it("restores it when a step link drawn before the sign-up drops it", () => {
    rememberOnboarding("email");
    mount();
    expect(replace).toHaveBeenCalledWith(`${STEP}&auth=email`, { scroll: false });
  });

  it("records an ?auth= brought in by an OAuth return, for the Back button, without navigating", () => {
    window.history.replaceState(null, "", `${STEP}&auth=google`);
    mount();
    expect(pendingOnboarding()).toBe("google");
    expect(replace).not.toHaveBeenCalled();
  });
});
