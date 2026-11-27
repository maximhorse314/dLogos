import "@testing-library/jest-dom";
import React from "react";
import { act, render } from "@testing-library/react";

/**
 * Leaving the flow after a write refreshes the page it lands on (`RefreshOnExit`): the router
 * reuses a page shown in the last 5 min (`staleTimes.dynamic`), which would hide the fan's vote.
 */

const refresh = jest.fn();
let pathname = "/nominate/comment";
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: jest.fn(), refresh }),
  usePathname: () => pathname,
  useSearchParams: () => null,
}));
jest.mock("next-themes", () => ({ ThemeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("@/app/_shared/analytics/initPosthog", () => ({ initPosthog: () => undefined }));
jest.mock("@/app/_shared/lib/viewer/actions", () => ({ loadViewerAction: () => Promise.resolve({ signedIn: true }) }));

import { FlowProviders } from "../islands/FlowProviders";

const tree = () => (
  <FlowProviders>
    <p>flow</p>
  </FlowProviders>
);

beforeEach(() => {
  jest.useFakeTimers();
  refresh.mockClear();
  pathname = "/nominate/comment";
});
afterEach(() => jest.useRealTimers());

describe("nominate: the page the flow exits to shows the fan's write", () => {
  it("refreshes the landing page when the fan leaves after a write", () => {
    const view = render(tree());
    pathname = "/nominate/rally";
    view.rerender(tree());
    view.unmount();
    act(() => jest.runAllTimers());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("leaves the landing page alone when the fan wrote nothing", () => {
    const view = render(tree());
    view.unmount();
    act(() => jest.runAllTimers());
    expect(refresh).not.toHaveBeenCalled();
  });

  it("does not refresh while the flow moves between its own steps", () => {
    const view = render(tree());
    pathname = "/nominate/rally";
    view.rerender(tree());
    pathname = "/nominate/done";
    view.rerender(tree());
    act(() => jest.runAllTimers());
    expect(refresh).not.toHaveBeenCalled();
  });
});
