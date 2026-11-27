import { act, render, screen } from "@testing-library/react";
import { lastHour, liveLines } from "../../_lib/derive";
import { formatUsd } from "../../_lib/format";
import { buildPageModel } from "../../_lib/model";
import { MockLayerSchema } from "../../_lib/schema";
import { hassabisMock } from "../../_data/mock/hassabis";
import { LiveFeed } from "../islands/LiveFeed";
import { LiveBody } from "../sections/Live";

const lines = liveLines(MockLayerSchema.parse(hassabisMock));

function rows(): HTMLElement[] {
  return Array.from(screen.getByRole("list", { name: "Live activity" }).children) as HTMLElement[];
}

describe("LiveFeed", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("starts on the newest seven, with the times the server printed", () => {
    render(<LiveFeed lines={lines} speaker="Demis" />);
    expect(rows()).toHaveLength(7);
    expect(rows()[0].textContent).toContain("Felix Wagner voted for Demis on Dwarkesh Podcast");
    expect(rows()[0].textContent).toContain("1 min ago");
  });

  it("brings in the next line on its cadence and keeps seven", () => {
    jest.useFakeTimers();
    render(<LiveFeed lines={lines} speaker="Demis" />);
    act(() => {
      jest.advanceTimersByTime(4200);
    });
    expect(rows()).toHaveLength(7);
    expect(rows()[0].getAttribute("data-live-key")).toBe(`${lines[7].id}:1`);
    expect(rows()[0].textContent).toContain("just now");
  });

  it("never repeats a row key when the feed restarts on a fresh copy of the lines", () => {
    jest.useFakeTimers();
    const { rerender } = render(<LiveFeed lines={lines} speaker="Demis" />);
    act(() => {
      jest.advanceTimersByTime(4200 + 5600);
    });
    // A server re-render (a refresh, or Fast Refresh in dev) sends the same lines in a new array.
    rerender(<LiveFeed lines={[...lines]} speaker="Demis" />);
    act(() => {
      jest.advanceTimersByTime(4200);
    });
    const keys = rows().map((row) => row.getAttribute("data-live-key"));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("brings in each queued line once, then holds instead of replaying the feed", () => {
    jest.useFakeTimers();
    render(<LiveFeed lines={lines} speaker="Demis" />);
    const keys = new Set(rows().map((row) => row.getAttribute("data-live-key") ?? ""));
    // Five minutes in one-second steps: long enough to run through the queue several times over.
    for (let step = 0; step < 300; step += 1) {
      act(() => {
        jest.advanceTimersByTime(1000);
      });
      for (const row of rows()) keys.add(row.getAttribute("data-live-key") ?? "");
    }
    const shown = Array.from(keys, (key) => key.slice(0, key.lastIndexOf(":")));
    expect(shown).toHaveLength(new Set(shown).size);
    expect(new Set(shown)).toEqual(new Set(lines.map((line) => line.id)));
  });

  it("brings lines in only while the feed is on screen", () => {
    jest.useFakeTimers();
    const original = window.IntersectionObserver;
    let report: (onScreen: boolean) => void = () => {};
    class ScreenObserver {
      constructor(callback: IntersectionObserverCallback) {
        report = (onScreen) =>
          callback([{ isIntersecting: onScreen } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      }
      observe = jest.fn();
      unobserve = jest.fn();
      disconnect = jest.fn();
    }
    window.IntersectionObserver = ScreenObserver as unknown as typeof IntersectionObserver;
    try {
      render(<LiveFeed lines={lines} speaker="Demis" />);
      act(() => report(false));
      act(() => {
        jest.advanceTimersByTime(20_000);
      });
      expect(rows()[0].getAttribute("data-live-key")).toBe(`${lines[0].id}:0`);
      act(() => report(true));
      act(() => {
        jest.advanceTimersByTime(6400);
      });
      // The next line in the queue, not one spent while nobody could see it.
      expect(rows()[0].getAttribute("data-live-key")).toBe(`${lines[7].id}:1`);
    } finally {
      window.IntersectionObserver = original;
    }
  });

  it("holds still under reduced motion", () => {
    jest.useFakeTimers();
    const original = window.matchMedia;
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }));
    try {
      render(<LiveFeed lines={lines} speaker="Demis" />);
      act(() => {
        jest.advanceTimersByTime(20_000);
      });
      expect(rows()[0].getAttribute("data-live-key")).toBe(`${lines[0].id}:0`);
    } finally {
      window.matchMedia = original;
    }
  });
});

describe("LiveBody", () => {
  it("never presents part of the last hour as all of it", async () => {
    const model = buildPageModel("musk", { stream: "off" }, "https://nlwezarmekvpiyifvudk.supabase.co");
    const hour = lastHour(model.mock);
    render(await LiveBody({ model }));
    const text = screen.getByText(/in the last hour/).textContent ?? "";
    // Shares and follows are not broken out, so the counted kinds can sum to less than the total.
    expect(hour.votes + hour.pledges + hour.questions).toBeLessThan(hour.total);
    expect(text).toBe(
      `${hour.total} actions in the last hour, including ${hour.votes} votes, ${hour.pledges} pledges worth ${formatUsd(hour.pledgedUsd)} and ${hour.questions} questions.`,
    );
  });
});
