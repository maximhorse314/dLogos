/**
 * SIGNING IN MUST NOT REMOUNT THE PAGE.
 *
 * AppShell used to return two structurally different trees — `<>{banner}{children}</>`
 * signed out, and `<>{banner}<chrome/><main>{children}</main></>` signed in. React
 * reconciles by position, so the moment `authForShell` flipped, `{children}` moved to a
 * different slot under a different parent and the WHOLE PAGE SUBTREE was unmounted and
 * remounted. Every piece of page state died with it.
 *
 * That is not a cosmetic flash. A fan voting for the first time enters their name and
 * email inline; `shallowLoginEmail` mints their identity, which flips auth mid-interaction:
 *  - the Vote button opened the nominate flow and the remount destroyed it ~700ms later,
 *    taking `useEngageQuickVote`'s target/isOpen with it;
 *  - the form-submit path posted the vote, then `handleSignSuccess`'s 1500ms continuation
 *    fired `setFlowContinuation` on the unmounted instance, so the fresh mount opened
 *    nothing and the fan was left on the signed card with no way forward.
 * Measured in a browser before the fix: modal present at t+0.5s, gone by t+1.2s, exactly
 * when `userInfo.id` appeared in localStorage.
 *
 * The invariant is therefore about IDENTITY, not markup: the same child instance survives
 * the flip. These tests count mounts, because that is the thing that broke.
 */
let signedIn = false;

jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: signedIn, isLoaded: true }),
}));
jest.mock("next/router", () => ({
  useRouter: () => ({ pathname: "/podcasts/[slug]/guests/[xHandle]", asPath: "/podcasts/p/guests/g" }),
}));
jest.mock("@/contexts/SidebarContext", () => ({
  useSidebar: () => ({ isCollapsed: false, toggleSidebar: jest.fn() }),
}));
jest.mock("@/contexts/BrandContext", () => ({
  useBrand: () => ({ id: "dlogos" }),
}));
// The chrome itself is not under test and drags in the whole navbar tree.
jest.mock("@/components/LeftSidebar", () => ({ LeftSidebar: () => <div data-testid="sidebar" /> }));
jest.mock("@/components/TopNavbar", () => ({ TopNavbar: () => <div data-testid="topnavbar" /> }));

import { render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";

/** Counts mounts, and holds state that only survives if the instance does. */
function Page({ onMount }: { onMount: () => void }) {
  const [typed, setTyped] = useState("");
  useEffect(() => {
    onMount();
    // A fan's half-filled sign form, standing in for every piece of page state
    // the remount used to destroy.
    setTyped("fan@example.com");
  }, [onMount]);
  return <div data-testid="page">{typed}</div>;
}

beforeEach(() => {
  signedIn = false;
});

it("does not remount the page when the fan signs in", () => {
  const onMount = jest.fn();
  const { rerender } = render(
    <AppShell initialAuthSignal={false}>
      <Page onMount={onMount} />
    </AppShell>
  );
  expect(onMount).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("topnavbar")).not.toBeInTheDocument();

  // The auth flip: what shallowLoginEmail does to a signed-out fan mid-vote.
  signedIn = true;
  rerender(
    <AppShell initialAuthSignal={false}>
      <Page onMount={onMount} />
    </AppShell>
  );

  // The chrome arrives...
  expect(screen.getByTestId("topnavbar")).toBeInTheDocument();
  // ...and the page underneath is the same instance it always was.
  expect(onMount).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("page")).toHaveTextContent("fan@example.com");
});

it("does not remount the page when the fan signs out", () => {
  signedIn = true;
  const onMount = jest.fn();
  const { rerender } = render(
    <AppShell initialAuthSignal>
      <Page onMount={onMount} />
    </AppShell>
  );
  expect(onMount).toHaveBeenCalledTimes(1);

  signedIn = false;
  rerender(
    <AppShell initialAuthSignal>
      <Page onMount={onMount} />
    </AppShell>
  );

  expect(screen.queryByTestId("topnavbar")).not.toBeInTheDocument();
  expect(onMount).toHaveBeenCalledTimes(1);
});

/**
 * The wrapper now renders in both states, so it has to be inert when the shell is off:
 * no box (`display: contents`) and no second `main` landmark on pages that render their
 * own. Without this the fix would trade a remount for a layout and a11y regression on
 * every signed-out page.
 */
it("leaves no layout or landmark behind when the shell is off", () => {
  const { container, rerender } = render(
    <AppShell initialAuthSignal={false}>
      <div data-testid="page" />
    </AppShell>
  );
  const main = container.querySelector("main");
  expect(main).not.toBeNull();
  expect(main).toHaveClass("contents");
  expect(main).toHaveAttribute("role", "presentation");
  expect(main).not.toHaveAttribute("data-app-shell-main");

  signedIn = true;
  rerender(
    <AppShell initialAuthSignal={false}>
      <div data-testid="page" />
    </AppShell>
  );
  const shellMain = container.querySelector("main");
  expect(shellMain).toBe(main); // same node — the proof it was never re-created
  expect(shellMain).not.toHaveClass("contents");
  expect(shellMain).not.toHaveAttribute("role");
  expect(shellMain).toHaveAttribute("data-app-shell-main");
});
