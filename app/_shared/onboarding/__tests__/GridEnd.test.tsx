import type { ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { GridEnd, SpeakerTile } from "../tiles";

// jsdom has no IntersectionObserver, and jest.setup.js's stand-in never calls back: this one is driven by hand.
type Fake = { callback: IntersectionObserverCallback; options?: IntersectionObserverInit; observed: Element[]; disconnected: boolean };
let observers: Fake[] = [];
const realObserver = window.IntersectionObserver;

beforeEach(() => {
  observers = [];
  window.IntersectionObserver = class {
    private fake: Fake;
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.fake = { callback, options, observed: [], disconnected: false };
      observers.push(this.fake);
    }
    observe(node: Element) {
      this.fake.observed.push(node);
    }
    disconnect() {
      this.fake.disconnected = true;
    }
    unobserve() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
});

afterEach(() => {
  window.IntersectionObserver = realObserver;
});

const live = () => observers.filter((o) => !o.disconnected);
const scrollNear = (fake: Fake) =>
  fake.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);

function grid(props: Partial<ComponentProps<typeof GridEnd>> = {}) {
  const onMore = props.onMore ?? jest.fn();
  const all = { hasMore: true, loading: false, shown: 24, onMore, more: "Show more podcasts", end: "That's every show.", ...props };
  return { onMore, all, ui: <div data-onboarding-scroll><GridEnd {...all} /></div> };
}

describe("GridEnd, the bottom of an endless picker grid", () => {
  it("loads the next page as the fan scrolls near it, watching the step's scroller well ahead of the edge", () => {
    const { onMore, ui } = grid();
    const { container } = render(ui);
    expect(live()).toHaveLength(1);
    expect(live()[0].options?.root).toBe(container.querySelector("[data-onboarding-scroll]"));
    expect(live()[0].options?.rootMargin).toBe("0px 0px 900px 0px");
    scrollNear(live()[0]);
    expect(onMore).toHaveBeenCalledTimes(1);
    expect(live()).toHaveLength(0);
  });

  it("keeps going while pages add tiles; waits for a tap when one added nothing to see", () => {
    const { onMore, all, ui } = grid();
    const view = render(ui);
    scrollNear(live()[0]);
    view.rerender(<div data-onboarding-scroll><GridEnd {...all} loading /></div>);
    expect(screen.getByRole("status")).toHaveTextContent("Loading more");
    expect(screen.queryByRole("button")).toBeNull();

    // The page brought 24 more: it watches again.
    view.rerender(<div data-onboarding-scroll><GridEnd {...all} shown={48} /></div>);
    expect(live()).toHaveLength(1);
    scrollNear(live()[0]);
    expect(onMore).toHaveBeenCalledTimes(2);

    // This one brought nothing new to see (a category filter): no reading page after page, the button waits.
    view.rerender(<div data-onboarding-scroll><GridEnd {...all} shown={48} loading /></div>);
    view.rerender(<div data-onboarding-scroll><GridEnd {...all} shown={48} /></div>);
    expect(live()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Show more podcasts" }));
    expect(onMore).toHaveBeenCalledTimes(3);
  });

  it("says so once everything is shown, and shows nothing for an empty grid", () => {
    const { ui } = grid({ hasMore: false });
    const view = render(ui);
    expect(screen.getByText("That's every show.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(live()).toHaveLength(0);
    view.rerender(grid({ hasMore: false, shown: 0 }).ui);
    expect(screen.queryByText("That's every show.")).toBeNull();
  });
});

describe("SpeakerTile", () => {
  it("counts the person's votes, and says nothing about a show", () => {
    render(<SpeakerTile kol={{ x_handle: "@ada", first_name: "Ada Lovelace", votes_count: 1234 }} selected={false} onToggle={() => {}} />);
    expect(screen.getByRole("button", { name: "Ada Lovelace" })).toHaveTextContent("1.2K votes");
    expect(screen.queryByText(/wanted by fans/i)).toBeNull();
  });
});
