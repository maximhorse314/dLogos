import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { useSettledAndIdle, warmImage } from "../warmImages";

/**
 * The page's one image-warming queue: four in flight at most, each picture asked once, a failure
 * never retried, a queued picture dropped when its caller lets go. And the gate the play sections
 * open it with: near the viewport, then an idle moment.
 */

class FakeImage {
  static made: FakeImage[] = [];
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src = "";
  constructor() {
    FakeImage.made.push(this);
  }
}

/** One request answers, once. */
function fire(img: FakeImage, ok = true) {
  const done = ok ? img.onload : img.onerror;
  img.onload = null;
  img.onerror = null;
  done?.();
}

/** Lets every request the queue started (and the ones it starts after them) finish, so no test inherits a busy queue. */
function settleAll() {
  for (let i = 0; i < FakeImage.made.length; i += 1) fire(FakeImage.made[i]);
}

const realImage = window.Image;
beforeEach(() => {
  FakeImage.made = [];
  (window as unknown as { Image: unknown }).Image = FakeImage;
});
afterEach(() => {
  settleAll();
  window.Image = realImage;
});

const flush = () => act(async () => undefined);

describe("warmImage", () => {
  it("keeps four in flight and starts the next as one settles", async () => {
    const answers = Array.from({ length: 6 }, (_, i) => warmImage(`/img/${i}`));
    expect(FakeImage.made.map((i) => i.src)).toEqual(["/img/0", "/img/1", "/img/2", "/img/3"]);
    fire(FakeImage.made[0]);
    expect(FakeImage.made).toHaveLength(5);
    await expect(answers[0]).resolves.toBe(true);
  });

  it("asks for a picture once, and never again after it failed", async () => {
    const first = warmImage("/img/a");
    fire(FakeImage.made[0], false);
    await expect(first).resolves.toBe(false);
    await expect(warmImage("/img/a")).resolves.toBe(false);
    expect(FakeImage.made).toHaveLength(1);
  });

  it("drops a queued picture when its caller lets go, and queues it again on a later ask", async () => {
    for (let i = 0; i < 4; i += 1) void warmImage(`/busy/${i}`);
    const controller = new AbortController();
    const dropped = warmImage("/img/late", controller.signal);
    controller.abort();
    await expect(dropped).resolves.toBe(false);
    void warmImage("/img/late");
    fire(FakeImage.made[0]);
    expect(FakeImage.made.map((i) => i.src)).toContain("/img/late");
  });
});

describe("useSettledAndIdle", () => {
  function Probe({ onReady }: { onReady: (ready: boolean) => void }) {
    const ref = useRef<HTMLDivElement | null>(null);
    onReady(useSettledAndIdle(ref));
    return <div ref={ref} />;
  }

  type Entry = { isIntersecting: boolean; intersectionRect: { height: number }; boundingClientRect: { height: number }; rootBounds: { height: number } };
  const entry = (visible: number, section = 600, viewport = 900): Entry => ({
    isIntersecting: visible > 0,
    intersectionRect: { height: visible },
    boundingClientRect: { height: section },
    rootBounds: { height: viewport },
  });

  let observed: ((entries: Entry[]) => void) | null = null;
  beforeEach(() => {
    jest.useFakeTimers();
    (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
      constructor(cb: typeof observed) {
        observed = cb;
      }
      observe() {}
      disconnect() {}
    };
  });
  afterEach(() => {
    jest.useRealTimers();
    delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
  });

  it("opens once the section has held the screen for a second and the browser is idle", async () => {
    const seen: boolean[] = [];
    render(<Probe onReady={(r) => seen.push(r)} />);
    expect(seen.at(-1)).toBe(false);
    act(() => observed?.([entry(0)]));
    act(() => jest.advanceTimersByTime(2000));
    expect(seen.at(-1)).toBe(false);
    act(() => observed?.([entry(400)]));
    act(() => jest.advanceTimersByTime(900));
    expect(seen.at(-1)).toBe(false);
    act(() => jest.advanceTimersByTime(150));
    act(() => jest.advanceTimersByTime(250)); // then the idle moment
    await flush();
    expect(seen.at(-1)).toBe(true);
  });

  it("stays shut for a section scrolled past: on screen, then gone before the second is up", async () => {
    const seen: boolean[] = [];
    render(<Probe onReady={(r) => seen.push(r)} />);
    act(() => observed?.([entry(100)]));
    act(() => jest.advanceTimersByTime(2000));
    act(() => observed?.([entry(500)]));
    act(() => jest.advanceTimersByTime(700));
    act(() => observed?.([entry(100)]));
    act(() => jest.advanceTimersByTime(3000));
    await flush();
    expect(seen.at(-1)).toBe(false);
  });

  it("counts half the viewport for a section taller than the screen", async () => {
    const seen: boolean[] = [];
    render(<Probe onReady={(r) => seen.push(r)} />);
    act(() => observed?.([entry(500, 2400, 900)]));
    act(() => jest.advanceTimersByTime(1050));
    act(() => jest.advanceTimersByTime(250));
    await flush();
    expect(seen.at(-1)).toBe(true);
  });
});
