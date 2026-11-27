import { act, fireEvent, render } from "@testing-library/react";
import {
  ACTIVITY_ROTATE_MS,
  NominationActivityTicker,
} from "@/components/nomination/NominationActivityTicker";
import type { NominationActivity } from "@/lib/nomination/activityTypes";

/**
 * The ticker's three load-bearing behaviours, none of which a screenshot shows:
 * an empty one still takes its line (or a row of cards stops bottoming out
 * flat), ages are measured against the payload's snapshot rather than the wall
 * clock (a clock read during render bails hydration on these CDN-cached pages,
 * g116), and it advances on a timer rather than rAF (rAF is paused in a hidden
 * tab, so anything gated on one deadlocks, g50).
 */

const rows: NominationActivity[] = [
  { id: "a", kind: "vote", actorName: "The Master Builder", createdAt: "2026-08-14T10:00:00.000Z" },
  { id: "b", kind: "question", actorName: "Grace Hopper", createdAt: "2026-08-17T10:00:00.000Z" },
];
const ASOF = "2026-08-18T10:00:00.000Z";

let matches = false;
beforeEach(() => {
  matches = false;
  jest.useFakeTimers();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches,
      media: query,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
      onchange: null,
    }),
  });
});
afterEach(() => {
  jest.useRealTimers();
});

const active = (c: HTMLElement) =>
  Array.from(c.querySelectorAll("span[class*='line']")).find(
    (el) => el.getAttribute("aria-hidden") !== "true",
  );

describe("NominationActivityTicker", () => {
  it("renders every line but reveals one, so advancing cannot resize the card", () => {
    const { container } = render(<NominationActivityTicker activity={rows} asOf={ASOF} />);
    const lines = container.querySelectorAll("span[class*='line']");
    expect(lines).toHaveLength(2);
    expect(Array.from(lines).filter((el) => el.getAttribute("aria-hidden") !== "true")).toHaveLength(1);
  });

  it("states the actor, the verb and an age measured against the SNAPSHOT", () => {
    const { container } = render(<NominationActivityTicker activity={rows} asOf={ASOF} />);
    // 2026-08-14 against a 2026-08-18 snapshot is 4 days, whatever today is.
    expect(active(container)!.textContent).toContain("The Master Builder");
    expect(active(container)!.textContent).toContain("voted");
    expect(active(container)!.textContent).toContain("4d ago");
  });

  it("advances on a timer", () => {
    const { container } = render(<NominationActivityTicker activity={rows} asOf={ASOF} />);
    expect(active(container)!.textContent).toContain("The Master Builder");
    act(() => {
      jest.advanceTimersByTime(ACTIVITY_ROTATE_MS);
    });
    expect(active(container)!.textContent).toContain("Grace Hopper");
  });

  it("pauses while a pointer is down or hovering, and resumes on release or cancel", () => {
    const { container } = render(<NominationActivityTicker activity={rows} asOf={ASOF} />);
    const ticker = container.querySelector("[data-nomination-activity='live']")!;
    fireEvent.pointerDown(ticker);
    act(() => {
      jest.advanceTimersByTime(ACTIVITY_ROTATE_MS * 2);
    });
    expect(active(container)!.textContent).toContain("The Master Builder");
    fireEvent.pointerUp(ticker);
    act(() => {
      jest.advanceTimersByTime(ACTIVITY_ROTATE_MS);
    });
    expect(active(container)!.textContent).toContain("Grace Hopper");

    // A touch that turns into a scroll fires pointercancel, not pointerup, and
    // that must resume too, or a scroll permanently freezes the ticker.
    fireEvent.pointerDown(ticker);
    fireEvent.pointerCancel(ticker);
    act(() => {
      jest.advanceTimersByTime(ACTIVITY_ROTATE_MS);
    });
    expect(active(container)!.textContent).toContain("The Master Builder");
  });

  it("holds the first line under prefers-reduced-motion instead of hiding the information", () => {
    matches = true;
    const { container } = render(<NominationActivityTicker activity={rows} asOf={ASOF} />);
    act(() => {
      jest.advanceTimersByTime(12_000);
    });
    expect(active(container)!.textContent).toContain("The Master Builder");
  });

  /*
   * THE HEIGHT LAW. A quiet card must occupy the same space as a busy one, or a
   * grid row ends ragged — and it must state nothing rather than invent a pulse.
   */
  it("reserves the line when there is nothing to show, and says so", () => {
    const { container } = render(<NominationActivityTicker activity={[]} asOf={ASOF} />);
    const box = container.querySelector("[data-nomination-activity]");
    expect(box).toHaveAttribute("data-nomination-activity", "empty");
    expect(box!.textContent).toBe("");
  });

  it("collapses to nothing when the host opts out of the reservation", () => {
    const { container } = render(
      <NominationActivityTicker activity={[]} asOf={ASOF} reserveHeight={false} />,
    );
    expect(container.querySelector("[data-nomination-activity]")).toBeNull();
  });

  it("renders nothing rather than a bare dot when the snapshot is missing", () => {
    const { container } = render(<NominationActivityTicker activity={rows} asOf={undefined} />);
    expect(container.querySelector("[data-nomination-activity]")).toHaveAttribute(
      "data-nomination-activity",
      "empty",
    );
  });

  it("drops a row whose kind has no verb rather than guessing one", () => {
    const { container } = render(
      <NominationActivityTicker
        activity={[
          ...rows,
          { id: "c", kind: "teleported", actorName: "Nobody", createdAt: ASOF },
        ]}
        asOf={ASOF}
      />,
    );
    expect(container.querySelectorAll("span[class*='line']")).toHaveLength(2);
  });
});
