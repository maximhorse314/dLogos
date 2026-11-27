/**
 * The closer band's rotating pair, as a click target.
 *
 * User testing (2026-08) reported "Vote this nomination not working". The pair
 * was a `<Link key={pair.id}>`, so rotation destroyed and recreated the ANCHOR
 * every 4.5s: a press whose mousedown lands on one node and whose mouseup lands
 * on its replacement produces no click at all. Hover paused rotation, which is
 * why it mostly held up on a desktop and not at all on a touch device, where
 * there is no mouseenter to pause anything.
 *
 * Both properties are pinned here because both are invisible in a screenshot: a
 * band that swallows one press in N looks exactly like a band that works.
 */
import React from "react";
import { render, act } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import { CloserBand } from "../CloserBand";
import type { ExploreNomination } from "../types";

/* Money badges own a TanStack read and are not what this suite is about. */
jest.mock("@/components/pledges/NominationMoneyBadges", () => ({
  NominationMoneyBadges: () => null,
}));

const pairs: ExploreNomination[] = [
  {
    id: "a",
    guest: "Michael Saylor",
    podcast: "The Joe Rogan Experience",
    href: "/podcasts/jre/guests/saylor",
    votes: 1041,
  },
  {
    id: "b",
    guest: "Alice Johnson",
    podcast: "The Joe Rogan Experience",
    href: "/podcasts/jre/guests/alice",
    votes: 46,
  },
  /*
   * THREE, not two. With two pairs the index wraps back to the first after two
   * ticks, so "the pair did not move" and "the pair moved twice" look identical
   * and the held-pointer test passes against the unfixed component.
   */
  {
    id: "c",
    guest: "Elon Musk",
    podcast: "The Joe Rogan Experience",
    href: "/podcasts/jre/guests/elon",
    votes: 40,
  },
] as unknown as ExploreNomination[];

const ROTATE_MS = 4500;
const anchor = (c: HTMLElement) => c.querySelector("a[href^='/podcasts']") as HTMLAnchorElement;

/*
 * jsdom (this repo's version) has no PointerEvent constructor, so
 * @testing-library/dom's fireEvent.pointerDown/Up falls back to a plain
 * Event whose init dict silently drops clientX/clientY (they aren't valid
 * EventInit keys for base Event). Build the event by hand and stamp the
 * coordinates on as own properties instead, since React's SyntheticEvent reads
 * them straight off the native event, own-property or not.
 */
function firePointer(
  el: HTMLElement,
  type: "pointerdown" | "pointerup" | "pointercancel",
  clientX = 0,
  clientY = 0,
) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { clientX, clientY });
  act(() => {
    el.dispatchEvent(event);
  });
}

describe("CloserBand rotating pair", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("keeps the same anchor node across a rotation tick", () => {
    const { container } = render(<CloserBand pairs={pairs} />);
    const before = anchor(container);
    expect(before).toHaveAttribute("href", "/podcasts/jre/guests/saylor");

    act(() => {
      jest.advanceTimersByTime(ROTATE_MS + 50);
    });

    const after = anchor(container);
    // The node the fan is pressing survives; only what is inside it changes.
    expect(after).toBe(before);
    expect(before.isConnected).toBe(true);
    expect(after).toHaveAttribute("href", "/podcasts/jre/guests/alice");
  });

  it("holds the pair still while a pointer is down, with no hover involved", () => {
    const { container } = render(<CloserBand pairs={pairs} />);
    const link = anchor(container);

    // A touch device fires no mouseenter, so pointerdown is the only signal
    // that a finger is on the pair.
    fireEvent.pointerDown(link);
    act(() => {
      jest.advanceTimersByTime(ROTATE_MS * 2);
    });

    expect(anchor(container)).toHaveAttribute("href", "/podcasts/jre/guests/saylor");

    fireEvent.pointerUp(link);
    act(() => {
      jest.advanceTimersByTime(ROTATE_MS + 50);
    });
    // Released, it carries on: the pause is for the press, not a full stop.
    expect(anchor(container)).toHaveAttribute("href", "/podcasts/jre/guests/alice");
  });

  it("does not resume under a pointer that is still hovering after a click", () => {
    const { container } = render(<CloserBand pairs={pairs} />);
    const link = anchor(container);

    // mouseOver, not mouseEnter: React emulates onMouseEnter from the bubbling
    // mouseover event, so a native mouseenter never reaches the handler.
    fireEvent.mouseOver(link);
    fireEvent.pointerDown(link);
    fireEvent.pointerUp(link);
    act(() => {
      jest.advanceTimersByTime(ROTATE_MS * 2);
    });

    // Hover and press are tracked apart precisely so releasing the button does
    // not start the pair moving under a pointer that never left.
    expect(anchor(container)).toHaveAttribute("href", "/podcasts/jre/guests/saylor");
  });

  it("swipes to the next pair on a leftward drag, and does not follow the link", () => {
    const { container } = render(<CloserBand pairs={pairs} />);
    const link = anchor(container);

    firePointer(link, "pointerdown", 200, 100);
    firePointer(link, "pointerup", 130, 102); // 70px left, ~2px vertical
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    let prevented = false;
    act(() => {
      prevented = !link.dispatchEvent(click);
    });

    expect(anchor(container)).toHaveAttribute("href", "/podcasts/jre/guests/alice");
    expect(prevented).toBe(true);
  });

  it("swipes to the previous pair on a rightward drag, wrapping from the first pair to the last", () => {
    const { container } = render(<CloserBand pairs={pairs} />);
    const link = anchor(container);

    firePointer(link, "pointerdown", 100, 100);
    firePointer(link, "pointerup", 170, 98); // 70px right

    expect(anchor(container)).toHaveAttribute("href", "/podcasts/jre/guests/elon");
  });

  it("does not swallow a later, unrelated tap when the browser fires no click after the swipe", () => {
    // Real Chromium fires no click at all following a drag this long, so
    // there is nothing here for handleClick to disarm suppressClick on -
    // exactly the gap that let one swipe eat the next honest tap.
    const { container } = render(<CloserBand pairs={pairs} />);
    const link = anchor(container);

    firePointer(link, "pointerdown", 200, 100);
    firePointer(link, "pointerup", 130, 102); // swipe; no click dispatched after it
    expect(anchor(container)).toHaveAttribute("href", "/podcasts/jre/guests/alice");

    firePointer(link, "pointerdown", 50, 50);
    firePointer(link, "pointerup", 50, 50); // plain tap, no movement
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    let prevented = false;
    act(() => {
      prevented = !link.dispatchEvent(click);
    });

    expect(prevented).toBe(false);
  });

  it("ignores a drag under the threshold and a mostly-vertical drag, leaving a plain tap to navigate", () => {
    const { container } = render(<CloserBand pairs={pairs} />);
    const link = anchor(container);

    // Under the 40px threshold: no swipe.
    firePointer(link, "pointerdown", 100, 100);
    firePointer(link, "pointerup", 120, 100);
    expect(anchor(container)).toHaveAttribute("href", "/podcasts/jre/guests/saylor");

    // Mostly vertical: no swipe, page scroll wins.
    firePointer(link, "pointerdown", 100, 100);
    firePointer(link, "pointerup", 110, 200);
    expect(anchor(container)).toHaveAttribute("href", "/podcasts/jre/guests/saylor");

    // A plain tap (no movement at all) still navigates: the click is never
    // suppressed unless a real swipe happened.
    firePointer(link, "pointerdown", 100, 100);
    firePointer(link, "pointerup", 100, 100);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    let prevented = false;
    act(() => {
      prevented = !link.dispatchEvent(click);
    });
    expect(prevented).toBe(false);
  });

  it("re-arms the rotation clock after a swipe, so the next auto-advance is a full interval away", () => {
    const { container } = render(<CloserBand pairs={pairs} />);
    const link = anchor(container);

    act(() => {
      jest.advanceTimersByTime(ROTATE_MS - 200);
    });
    firePointer(link, "pointerdown", 200, 100);
    firePointer(link, "pointerup", 130, 100); // swipe, 200ms before the old tick
    expect(anchor(container)).toHaveAttribute("href", "/podcasts/jre/guests/alice");

    // Without a re-arm the stale interval would have fired 200ms later.
    act(() => {
      jest.advanceTimersByTime(300);
    });
    expect(anchor(container)).toHaveAttribute("href", "/podcasts/jre/guests/alice");

    // The full interval away, it advances on its own again.
    act(() => {
      jest.advanceTimersByTime(ROTATE_MS - 300 + 50);
    });
    expect(anchor(container)).toHaveAttribute("href", "/podcasts/jre/guests/elon");
  });
});
