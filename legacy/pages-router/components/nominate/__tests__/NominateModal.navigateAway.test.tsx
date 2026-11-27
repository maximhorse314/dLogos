/**
 * Leaving the takeover for another page.
 *
 * The deck's "Explore more nominations" was reported dead in user testing. It
 * was a plain `<Link>` inside a dialog mounted ABOVE the page, so the route
 * changed behind an overlay that was still covering the viewport — verified in
 * a browser on /explore, where after the push the dialog was still
 * `position: fixed` over the whole screen with the flow's own textarea painted
 * at its centre.
 *
 * The order is the part worth pinning. Closing first leaves a gap where the
 * takeover is gone and the destination has not landed, and on the engage
 * provider's mount closing first is a `history.back()` that races the push and
 * then undoes it (j109). So: navigate, and close once it lands.
 */
import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { useRouter } from "next/router";
import { NominateModal } from "../NominateModal";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import type { EngageOpenConfig } from "@/components/nominate/nominateOpenConfig";

jest.mock("@/prototypes/nominate/components/commit", () => ({
  toUserIdentity: () => null,
}));

/**
 * The flow, stubbed down to the one seam this suite is about: a button that
 * asks to leave, exactly as the deck's exits do.
 */
jest.mock("@/prototypes/nominate/components/NominateFlow", () => ({
  NominateFlow: ({ onNavigateAway }: { onNavigateAway?: (href: string) => void }) => (
    <button type="button" onClick={() => onNavigateAway?.("/explore")}>
      Explore more nominations
    </button>
  ),
}));

const config: EngageOpenConfig = { intent: ENGAGE_INTENTS.QUICK_VOTE, context: "p:s" };

describe("NominateModal navigate-away", () => {
  afterEach(() => jest.clearAllMocks());

  it("navigates first and closes only once the destination has landed", async () => {
    const order: string[] = [];
    let resolvePush: (value: boolean) => void = () => undefined;
    const push = jest.fn(() => {
      order.push("push");
      return new Promise<boolean>((resolve) => {
        resolvePush = resolve;
      });
    });
    const onClose = jest.fn(() => order.push("close"));
    (useRouter as jest.Mock).mockReturnValue({ push, replace: jest.fn(), events: { on: jest.fn(), off: jest.fn() } });

    render(<NominateModal open onClose={onClose} config={config} />);
    screen.getByRole("button", { name: /explore more nominations/i }).click();

    expect(push).toHaveBeenCalledWith("/explore");
    // Still open: closing here is the gap where the fan sees neither the flow
    // nor the page they asked for.
    expect(onClose).not.toHaveBeenCalled();

    resolvePush(true);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(order).toEqual(["push", "close"]);
  });

  it("still closes when the navigation is superseded", async () => {
    // Next rejects this promise when another navigation cancels it. A bare
    // `.then` would leave the dialog standing over a page nobody asked to stay
    // on, with nothing on screen saying why.
    const push = jest.fn(() => Promise.reject(new Error("Route Cancelled")));
    const onClose = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({ push, replace: jest.fn(), events: { on: jest.fn(), off: jest.fn() } });

    render(<NominateModal open onClose={onClose} config={config} />);
    screen.getByRole("button", { name: /explore more nominations/i }).click();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("defers to an owner that pushed its own history entry", async () => {
    const push = jest.fn(() => Promise.resolve(true));
    const onClose = jest.fn();
    const onNavigateAway = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({ push, replace: jest.fn(), events: { on: jest.fn(), off: jest.fn() } });

    render(
      <NominateModal open onClose={onClose} config={config} onNavigateAway={onNavigateAway} />
    );
    screen.getByRole("button", { name: /explore more nominations/i }).click();

    // The engage provider's own seam replaces its synthetic same-URL entry
    // rather than pushing past it, so the default must stand aside entirely.
    expect(onNavigateAway).toHaveBeenCalledWith("/explore");
    expect(push).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
