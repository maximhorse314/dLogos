import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  TEASER_FADE_MS,
  TEASER_HOLD_MS,
  TEASER_MOUNT_MS,
  TEASER_FIRST_QUESTION_MS,
  TEASER_QUESTION_MS,
  TeaserLayer,
  shuffledPairs,
  useTeaserRotation,
  type TeaserPair,
} from "../SocketTeaser";

/*
 * jsdom never loads images, so the preload is stubbed: a src containing
 * "bad" fails, anything else loads with a real width.
 */
class StubImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 0;
  set src(value: string) {
    void Promise.resolve().then(() => {
      if (value.includes("bad")) {
        this.onerror?.();
      } else {
        this.naturalWidth = 120;
        this.onload?.();
      }
    });
  }
}

const realImage = window.Image;

beforeEach(() => {
  jest.useFakeTimers();
  (window as unknown as { Image: unknown }).Image = StubImage;
});

afterEach(() => {
  jest.useRealTimers();
  (window as unknown as { Image: unknown }).Image = realImage;
});

const advance = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

const pair = (key: string, speakerSrc = `/${key}-face.jpg`, showSrc = `/${key}-show.jpg`): TeaserPair => ({
  key,
  speakerSrc,
  showSrc,
  speakerName: `Speaker ${key}`,
  showName: `Show ${key}`,
});

/** A Fisher-Yates draw that always keeps each item where it is. */
const KEEP_ORDER = () => 0.999999;

/** Both sockets fed from ONE rotation, the way PairStage wires them. */
function Harness({ pairs }: { pairs: TeaserPair[] }) {
  // The order is pinned so the steps below are assertable; a real visit shuffles.
  const rotation = useTeaserRotation(pairs, KEEP_ORDER);
  return (
    <>
      <div data-side="speaker">
        <TeaserLayer src={rotation.current?.speakerSrc ?? null} visible={rotation.visible} />
      </div>
      <div data-side="show">
        <TeaserLayer src={rotation.current?.showSrc ?? null} visible={rotation.visible} />
      </div>
      <button onClick={() => rotation.hold(true)}>hold</button>
      <button onClick={() => rotation.hold(false)}>release</button>
    </>
  );
}

function side(container: HTMLElement, name: "speaker" | "show") {
  const root = container.querySelector(`[data-side="${name}"]`) as HTMLElement;
  const image = root.querySelector("img");
  return {
    src: image?.getAttribute("src") ?? null,
    on: image?.classList.contains("socketTeaseOn") ?? false,
    questionAway: root.querySelector(".socketQ")?.classList.contains("socketQAway") ?? false,
  };
}

const PAIRS = [pair("a"), pair("b")];

describe("useTeaserRotation", () => {
  it("holds a pair for at least 4 seconds, by request", () => {
    expect(TEASER_HOLD_MS).toBeGreaterThanOrEqual(4000);
  });

  it("starts on the plain ? and holds it longer before the first suggestion", async () => {
    expect(TEASER_FIRST_QUESTION_MS).toBeGreaterThanOrEqual(3000);
    const { container } = render(<Harness pairs={PAIRS} />);
    // Where the first pair used to arrive: still the ? on both sides.
    await advance(TEASER_QUESTION_MS + TEASER_MOUNT_MS);
    expect(side(container, "speaker")).toEqual({ src: null, on: false, questionAway: false });
    expect(side(container, "show")).toEqual({ src: null, on: false, questionAway: false });
    await advance(TEASER_FIRST_QUESTION_MS - TEASER_QUESTION_MS);
    expect(side(container, "speaker")).toEqual({ src: "/a-face.jpg", on: true, questionAway: true });
  });

  it("does nothing with no pairs: the plain ? on both sides", async () => {
    const { container } = render(<Harness pairs={[]} />);
    await advance(30_000);
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(side(container, "speaker").questionAway).toBe(false);
  });

  it("fades speaker and show in TOGETHER, holds, fades both back to the ?, then the next pair", async () => {
    const { container } = render(<Harness pairs={PAIRS} />);
    expect(side(container, "speaker")).toEqual({ src: null, on: false, questionAway: false });
    expect(side(container, "show")).toEqual({ src: null, on: false, questionAway: false });

    await advance(TEASER_FIRST_QUESTION_MS);
    // Mounted on both sides, not on yet: mounting already "on" would pop in.
    expect(side(container, "speaker")).toEqual({ src: "/a-face.jpg", on: false, questionAway: false });
    expect(side(container, "show")).toEqual({ src: "/a-show.jpg", on: false, questionAway: false });

    await advance(TEASER_MOUNT_MS);
    expect(side(container, "speaker")).toEqual({ src: "/a-face.jpg", on: true, questionAway: true });
    expect(side(container, "show")).toEqual({ src: "/a-show.jpg", on: true, questionAway: true });

    // Still up just before the hold ends.
    await advance(TEASER_FADE_MS + TEASER_HOLD_MS - 10);
    expect(side(container, "show").on).toBe(true);

    await advance(10);
    expect(side(container, "speaker")).toMatchObject({ on: false, questionAway: false });
    expect(side(container, "show")).toMatchObject({ on: false, questionAway: false });

    await advance(TEASER_FADE_MS + TEASER_QUESTION_MS + TEASER_MOUNT_MS);
    expect(side(container, "speaker")).toEqual({ src: "/b-face.jpg", on: true, questionAway: true });
    expect(side(container, "show")).toEqual({ src: "/b-show.jpg", on: true, questionAway: true });
  });

  it("keeps the pair up while it is held (pointer or focus on Vote now), then lets it go", async () => {
    const { container } = render(<Harness pairs={PAIRS} />);
    await advance(TEASER_FIRST_QUESTION_MS + TEASER_MOUNT_MS);
    fireEvent.click(screen.getByText("hold"));

    await advance(TEASER_FADE_MS + TEASER_HOLD_MS + 10_000);
    expect(side(container, "speaker")).toMatchObject({ src: "/a-face.jpg", on: true });

    fireEvent.click(screen.getByText("release"));
    await advance(500);
    expect(side(container, "speaker").on).toBe(false);
  });

  it("skips a pair when either image fails, rather than showing half of it", async () => {
    const { container } = render(<Harness pairs={[pair("broken", "/a-face.jpg", "/bad-show.jpg"), pair("b")]} />);
    await advance(TEASER_FIRST_QUESTION_MS + TEASER_MOUNT_MS);
    expect(side(container, "speaker").src).toBeNull();
    await advance(TEASER_QUESTION_MS + TEASER_MOUNT_MS);
    expect(side(container, "speaker")).toEqual({ src: "/b-face.jpg", on: true, questionAway: true });
    expect(side(container, "show")).toEqual({ src: "/b-show.jpg", on: true, questionAway: true });
  });

  it("stays on the ? when no pair loads", async () => {
    const { container } = render(<Harness pairs={[pair("x", "/bad-x.jpg"), pair("y", "/bad-y.jpg")]} />);
    await advance(60_000);
    expect(container.querySelectorAll("img")).toHaveLength(0);
  });

  it("fades the pair out when the rotation stops (the fan picked a side)", async () => {
    const { container, rerender } = render(<Harness pairs={PAIRS} />);
    await advance(TEASER_FIRST_QUESTION_MS + TEASER_MOUNT_MS);
    expect(side(container, "show").on).toBe(true);

    rerender(<Harness pairs={[]} />);
    await advance(0);
    expect(side(container, "show")).toMatchObject({ on: false, questionAway: false });
    await advance(30_000);
    expect(side(container, "show").on).toBe(false);
  });
});

describe("shuffledPairs", () => {
  const many = ["a", "b", "c", "d", "e", "f"].map((k) => pair(k));

  it("keeps every pair exactly once", () => {
    const out = shuffledPairs(many);
    expect(out.map((p) => p.key).sort()).toEqual(many.map((p) => p.key).sort());
    expect(many.map((p) => p.key)).toEqual(["a", "b", "c", "d", "e", "f"]); // input untouched
  });

  it("starts somewhere different across visits", () => {
    const firsts = new Set<string>();
    for (let i = 0; i < 60; i += 1) firsts.add(shuffledPairs(many)[0].key);
    expect(firsts.size).toBeGreaterThan(3);
  });
});
