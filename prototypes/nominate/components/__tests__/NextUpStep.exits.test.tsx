/**
 * The deck's ways out of the flow.
 *
 * User testing (2026-08) found "Explore more nominations" doing nothing. It was
 * a plain `<Link href="/explore">` inside a takeover that is mounted ABOVE the
 * page — the engage provider's tree, or a card that re-renders on the same
 * route — so the route changed BEHIND a dialog still covering the viewport.
 * Reproduced on /explore: after the push the dialog was still `position: fixed`
 * over the whole viewport, with the flow's own textarea painted at the centre of
 * the screen.
 *
 * These pin the seam that fixes it. Each one is the kind of thing that is
 * invisible when it breaks: a link that navigates behind an overlay looks
 * exactly like a link that does nothing.
 */
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { NextUpStep } from "../NextUpStep";
import type { Show, Speaker } from "../data";
import type { Payoff } from "../logic";

/*
 * The deck's own query, stubbed empty — an empty deck IS the done card, which is
 * where these exits live. Stubbing it also keeps TanStack and the network out of
 * a test about click handling.
 */
jest.mock("../useLiveRails", () => ({
  useRecommendations: () => ({ data: [], isLoading: false, isError: false }),
}));

const speaker = {
  key: "michael-saylor",
  name: "Michael Saylor",
  handle: "saylor",
  slug: "michael-saylor-62a357",
  imageUrl: null,
} as unknown as Speaker;

const show = {
  slug: "the-joe-rogan-experience-684639a4",
  name: "The Joe Rogan Experience",
  imageUrl: null,
} as unknown as Show;

const payoff = { kind: "existing", votes: 1041, href: null } as unknown as Payoff;

function renderDone(onNavigateAway?: (href: string) => void) {
  return render(
    <NextUpStep
      speaker={speaker}
      show={show}
      payoff={payoff}
      onRestart={jest.fn()}
      onNavigateAway={onNavigateAway}
    />
  );
}

describe("NextUpStep exits", () => {
  it("hands /explore to the shell instead of navigating on its own", () => {
    const onNavigateAway = jest.fn();
    renderDone(onNavigateAway);

    const link = screen.getByRole("link", { name: /explore more nominations/i });
    // The href is REAL, so cmd-click and "open in new tab" still work and the
    // page mount below needs no special case.
    expect(link).toHaveAttribute("href", "/explore");

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    fireEvent(link, event);

    expect(onNavigateAway).toHaveBeenCalledWith("/explore");
    // Load-bearing: without this the browser navigates too, behind the takeover.
    expect(event.defaultPrevented).toBe(true);
  });

  it("hands the dashboard link over the same way", () => {
    const onNavigateAway = jest.fn();
    renderDone(onNavigateAway);

    const link = screen.getByRole("link", { name: /go to your dashboard/i });
    expect(link).toHaveAttribute("href", "/");

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    fireEvent(link, event);

    expect(onNavigateAway).toHaveBeenCalledWith("/");
    expect(event.defaultPrevented).toBe(true);
  });

  it("leaves the links alone on a page mount, which has no shell to tell", () => {
    renderDone(undefined);

    const link = screen.getByRole("link", { name: /explore more nominations/i });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    fireEvent(link, event);

    // Nothing intercepted it: /nominate renders the flow with no modal around
    // it, so an ordinary Link is already correct there and must stay one.
    expect(event.defaultPrevented).toBe(false);
  });

  it("lets a modified click open a new tab rather than hijacking it", () => {
    const onNavigateAway = jest.fn();
    renderDone(onNavigateAway);

    const link = screen.getByRole("link", { name: /explore more nominations/i });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    fireEvent(link, event);

    expect(onNavigateAway).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("keeps the nomination link a new tab, which a takeover cannot swallow", () => {
    const onNavigateAway = jest.fn();
    renderDone(onNavigateAway);

    const link = screen.getByRole("link", { name: /see news on your nomination/i });
    expect(link).toHaveAttribute("target", "_blank");

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    fireEvent(link, event);

    // A new tab opens over nothing, so routing it through the shell would only
    // cost the fan the flow they are still standing in.
    expect(onNavigateAway).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});
