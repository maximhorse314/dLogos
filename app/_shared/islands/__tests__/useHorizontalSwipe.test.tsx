import { fireEvent, render } from "@testing-library/react";
import { useHorizontalSwipe } from "../useHorizontalSwipe";

function Frame({ onPrev, onNext }: { onPrev: () => void; onNext: () => void }) {
  return <div data-testid="frame" {...useHorizontalSwipe(onPrev, onNext)} />;
}

function swipe(el: HTMLElement, from: [number, number], to: [number, number]) {
  fireEvent.touchStart(el, { touches: [{ clientX: from[0], clientY: from[1] }] });
  fireEvent.touchEnd(el, { changedTouches: [{ clientX: to[0], clientY: to[1] }] });
}

describe("useHorizontalSwipe", () => {
  const setup = () => {
    const onPrev = jest.fn();
    const onNext = jest.fn();
    const { getByTestId } = render(<Frame onPrev={onPrev} onNext={onNext} />);
    return { el: getByTestId("frame"), onPrev, onNext };
  };

  it("swiping left goes to the next slide, swiping right to the previous", () => {
    const { el, onPrev, onNext } = setup();
    swipe(el, [200, 100], [100, 110]);
    expect(onNext).toHaveBeenCalledTimes(1);
    swipe(el, [100, 100], [200, 90]);
    expect(onPrev).toHaveBeenCalledTimes(1);
  });

  it("ignores taps, short drags and mostly vertical scrolls", () => {
    const { el, onPrev, onNext } = setup();
    swipe(el, [100, 100], [100, 100]);
    swipe(el, [100, 100], [130, 100]);
    swipe(el, [100, 100], [160, 300]);
    expect(onPrev).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
  });

  it("ignores multi-touch (pinch)", () => {
    const { el, onNext } = setup();
    fireEvent.touchStart(el, { touches: [{ clientX: 200, clientY: 100 }, { clientX: 250, clientY: 100 }] });
    fireEvent.touchEnd(el, { changedTouches: [{ clientX: 50, clientY: 100 }] });
    expect(onNext).not.toHaveBeenCalled();
  });
});
