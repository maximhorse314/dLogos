import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { ROTATE_EVERY_MS, useIdleRotation } from "../swipe/useIdleRotation";
import type { SwipeController } from "../swipe/useSwipeController";

const rotate = jest.fn(() => ({ id: "a" }));
const unrotate = jest.fn();
const dragX = { get: () => 0 };
const ctl = {
  deck: { ready: true, done: false, remaining: [{ id: "a" }, { id: "b" }, { id: "c" }], rotate, unrotate },
  anyOpen: false,
  shuffle: { spinning: false },
  hint: false,
  reducedMotion: false,
  dragX,
} as unknown as SwipeController;

const open = jest.fn();
const dragStart = jest.fn();

function Deck() {
  const root = useRef<HTMLDivElement>(null);
  useIdleRotation(ctl, root);
  return (
    <div ref={root}>
      <div data-swipe-top data-testid="card" onPointerDown={dragStart} onClick={open}>
        card
      </div>
    </div>
  );
}

// The deck is on screen from the start (jest.setup's observer never reports anything).
class OnScreen {
  constructor(private cb: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() {
    this.cb([{ isIntersecting: true }]);
  }
  disconnect() {}
}
const setupObserver = window.IntersectionObserver;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  window.IntersectionObserver = OnScreen as unknown as typeof IntersectionObserver;
});
afterEach(() => {
  jest.useRealTimers();
  window.IntersectionObserver = setupObserver;
});

function turn() {
  act(() => {
    jest.advanceTimersByTime(ROTATE_EVERY_MS);
  });
  expect(rotate).toHaveBeenCalledTimes(1);
}

function tap(el: HTMLElement) {
  fireEvent.pointerDown(el);
  fireEvent.pointerUp(el);
  fireEvent.click(el);
}

describe("a tap on the card right after an automatic turn", () => {
  it("brings back the card the fan reached for, and neither drags nor opens the one that arrived", () => {
    render(<Deck />);
    turn();
    tap(screen.getByTestId("card"));
    expect(unrotate).toHaveBeenCalledWith("a");
    expect(dragStart).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("acts normally on the next press", () => {
    render(<Deck />);
    turn();
    const card = screen.getByTestId("card");
    tap(card);
    act(() => {
      jest.runOnlyPendingTimers();
    });
    tap(card);
    expect(unrotate).toHaveBeenCalledTimes(1);
    expect(dragStart).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("is an ordinary tap once the turn is older than the grace window", () => {
    render(<Deck />);
    turn();
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    tap(screen.getByTestId("card"));
    expect(unrotate).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(1);
  });
});
