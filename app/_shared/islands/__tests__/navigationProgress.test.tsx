import React from "react";
import { act, render } from "@testing-library/react";

// `useLinkStatus` reads the enclosing <Link>'s status context; the mock provides one per link.
jest.mock("next/link", () => {
  const { createContext, useContext } = jest.requireActual<typeof import("react")>("react");
  const Status = createContext({ pending: false });
  return { Status, useLinkStatus: () => useContext(Status) };
});
const { Status } = jest.requireMock<{ Status: React.Context<{ pending: boolean }> }>("next/link");

import { LinkPendingReporter } from "@/app/_shared/primitives/linkPending";
import { CAP, FADE_MS, FINISH_MS, SHOW_AFTER_MS } from "@/app/_shared/lib/navigationProgress";
import { NavigationProgress } from "../NavigationProgress";

/** `links` maps a link id to its pending state; a missing id is an unmounted link. */
function Page({ links }: { links: Record<string, boolean> }) {
  return (
    <>
      <NavigationProgress />
      {Object.entries(links).map(([id, pending]) => (
        <Status.Provider key={id} value={{ pending }}>
          <LinkPendingReporter />
        </Status.Provider>
      ))}
    </>
  );
}

function setup(links: Record<string, boolean>) {
  const view = render(<Page links={links} />);
  return {
    bar: () => view.container.querySelector<HTMLElement>("[data-navigation-progress]")!,
    show: (next: Record<string, boolean>) => view.rerender(<Page links={next} />),
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const scale = (el: HTMLElement) => Number(/scaleX\(([\d.]+)\)/.exec(el.style.transform)?.[1] ?? 0);
/** Lets the bar's frames run for `ms` (fake timers drive `requestAnimationFrame` and `performance.now`). */
const run = (ms: number) => act(() => jest.advanceTimersByTime(ms));

test("a tap the router answers at once never shows the bar", () => {
  const { bar, show } = setup({ a: false });
  show({ a: true });
  run(SHOW_AFTER_MS - 20);
  show({ a: false });
  run(1000);
  expect(bar().style.opacity).toBe("0");
});

test("a tap that waits shows the bar after the delay, eases forward, then completes and fades", () => {
  const { bar, show } = setup({ a: false });
  show({ a: true });
  run(SHOW_AFTER_MS - 20);
  expect(bar().style.opacity).toBe("0");
  run(40);
  expect(bar().style.opacity).toBe("1");
  let last = scale(bar());
  for (let i = 0; i < 100; i += 1) {
    run(32);
    expect(scale(bar())).toBeGreaterThanOrEqual(last);
    last = scale(bar());
  }
  expect(last).toBeGreaterThan(0.5);
  expect(last).toBeLessThanOrEqual(CAP);
  show({ a: false });
  run(FINISH_MS + 20);
  expect(scale(bar())).toBe(1);
  run(FADE_MS);
  expect(bar().style.opacity).toBe("0");
});

test("only the last tapped link counts, and switching links keeps the bar's progress", () => {
  const { bar, show } = setup({ a: false, b: false });
  show({ a: true, b: false });
  run(1000);
  const before = scale(bar());
  show({ a: false, b: true }); // Next ends the first link's pending state when the second is tapped
  run(32);
  expect(bar().style.opacity).toBe("1");
  expect(scale(bar())).toBeGreaterThanOrEqual(before);
  show({ a: false, b: false });
  run(FINISH_MS + FADE_MS + 20);
  expect(bar().style.opacity).toBe("0");
});

test("a link that unmounts while pending clears its report", () => {
  const { bar, show } = setup({ a: true });
  run(SHOW_AFTER_MS + 20);
  expect(bar().style.opacity).toBe("1");
  show({});
  run(FINISH_MS + FADE_MS + 20);
  expect(bar().style.opacity).toBe("0");
});
