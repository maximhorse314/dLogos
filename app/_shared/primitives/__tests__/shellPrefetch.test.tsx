import { act, render } from "@testing-library/react";
import { ShellPrefetch } from "../shellPrefetch";

const prefetch = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ prefetch }) }));

/** Runs the page's timers (and the promises they settle) for `ms`. */
const tick = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
const prefetched = () => prefetch.mock.calls.map(([href]) => href);

describe("ShellPrefetch", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    prefetch.mockClear();
  });
  // The queue drains (its last beat finds it empty), so the next test's page starts a new one.
  afterEach(async () => {
    await tick(20_000);
    jest.useRealTimers();
  });

  it("starts at hydration, while the page is still loading and never idle, then one route per beat", async () => {
    // The page has not fired `load`, and the browser never finds an idle period (a phone on an animated page).
    const readyState = jest.spyOn(document, "readyState", "get").mockReturnValue("loading");
    const idle = jest.fn();
    window.requestIdleCallback = idle as unknown as typeof window.requestIdleCallback;
    try {
      render(
        <>
          <ShellPrefetch href="/podcasts/c/guests/d" order={0} />
          <ShellPrefetch href="/podcasts/c" order={1} />
        </>,
      );
      await tick(0);
      expect(prefetched()).toEqual(["/podcasts/c/guests/d"]);
      await tick(999);
      expect(prefetched()).toEqual(["/podcasts/c/guests/d"]);
      await tick(1);
      expect(prefetched()).toEqual(["/podcasts/c/guests/d", "/podcasts/c"]);
      expect(idle).not.toHaveBeenCalled();
    } finally {
      readyState.mockRestore();
      delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
    }
  });

  it("prefetches in the registry's order, whatever order the effects ran in", async () => {
    render(
      <>
        <ShellPrefetch href="/nominate" order={4} />
        <ShellPrefetch href="/nominate/comment" order={5} />
      </>,
    );
    render(
      <>
        <ShellPrefetch href="/podcasts/a/guests/b" order={0} />
        <ShellPrefetch href="/podcasts/a" order={1} />
      </>,
    );
    await tick(0);
    expect(prefetched()).toEqual(["/podcasts/a/guests/b"]);
    await tick(3000);
    expect(prefetched()).toEqual(["/podcasts/a/guests/b", "/podcasts/a", "/nominate", "/nominate/comment"]);
  });

  it("a saved page whose path is still on the way keeps its place ahead of the flow steps; no saved page is skipped", async () => {
    let resolveNomination: (href: string) => void = () => {};
    const nomination = new Promise<string | null>((resolve) => (resolveNomination = resolve));
    render(
      <>
        <ShellPrefetch href={nomination} order={0} />
        <ShellPrefetch href={Promise.resolve(null)} order={1} />
        <ShellPrefetch href="/nominate" order={4} />
      </>,
    );
    await tick(500);
    expect(prefetch).not.toHaveBeenCalled();
    resolveNomination("/podcasts/a/guests/b");
    await tick(0);
    expect(prefetched()).toEqual(["/podcasts/a/guests/b"]);
    // One beat later the empty saved route is skipped with no beat of its own, and `/nominate` goes.
    await tick(999);
    expect(prefetched()).toEqual(["/podcasts/a/guests/b"]);
    await tick(2);
    expect(prefetched()).toEqual(["/podcasts/a/guests/b", "/nominate"]);
  });
});
