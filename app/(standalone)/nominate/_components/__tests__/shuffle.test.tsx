import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  SHUFFLE_SHOW_MS,
  SHUFFLE_SINGLE_MS,
  SHUFFLE_SPEAKER_MS,
  frameSequence,
  frameTimes,
  pickLanding,
  useShuffle,
  type ShuffleFrame,
  type ShuffleLanding,
} from "../hooks/shuffle";

const item = (key: string): ShuffleFrame => ({ key, name: `Name ${key}`, src: `/${key}.jpg`, initials: key });
const POOL = ["a", "b", "c", "d", "e"].map(item);

/** A seeded rng, so a failure reproduces. */
function seeded(seed = 7) {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

describe("frameTimes", () => {
  it.each([SHUFFLE_SPEAKER_MS, SHUFFLE_SHOW_MS, SHUFFLE_SINGLE_MS])(
    "starts at 0, lands exactly on %ims, and slows down as it goes",
    (total) => {
      const times = frameTimes(total);
      expect(times[0]).toBe(0);
      expect(times[times.length - 1]).toBe(total);
      // Enough frames to read as a flicker through options, not a fade.
      expect(times.length).toBeGreaterThanOrEqual(8);
      const gaps = times.slice(1).map((t, i) => t - times[i]);
      gaps.forEach((gap) => expect(gap).toBeGreaterThan(0));
      // Decelerating: every gap at least the one before it (1ms rounding slack).
      gaps.slice(1).forEach((gap, i) => expect(gap).toBeGreaterThanOrEqual(gaps[i] - 1));
      // Fast at the start, a clear beat before the landing.
      expect(gaps[0]).toBeLessThan(80);
      expect(gaps[gaps.length - 1]).toBeGreaterThan(200);
    }
  );

  it("keeps the whole shuffle within the 1-3s the brief asks for", () => {
    for (const total of [SHUFFLE_SPEAKER_MS, SHUFFLE_SHOW_MS, SHUFFLE_SINGLE_MS]) {
      expect(total).toBeGreaterThanOrEqual(1000);
      expect(total).toBeLessThanOrEqual(3000);
    }
    // The show lands after the speaker, the way Spin's reels land left then right.
    expect(SHUFFLE_SHOW_MS).toBeGreaterThan(SHUFFLE_SPEAKER_MS);
  });
});

describe("pickLanding", () => {
  it("never lands on the one already in the socket", () => {
    const rng = seeded();
    for (let i = 0; i < 200; i += 1) {
      expect(pickLanding(POOL, "c", rng)?.key).not.toBe("c");
    }
  });

  it("returns null when there is nothing new to land on", () => {
    expect(pickLanding([], null, Math.random)).toBeNull();
    expect(pickLanding([item("a")], "a", Math.random)).toBeNull();
  });

  it("reaches every other option", () => {
    const rng = seeded(3);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i += 1) seen.add(pickLanding(POOL, "a", rng)!.key);
    expect(Array.from(seen).sort()).toEqual(["b", "c", "d", "e"]);
  });
});

describe("frameSequence", () => {
  it("ends on the landing and never shows the same face twice in a row", () => {
    const rng = seeded(11);
    for (let run = 0; run < 50; run += 1) {
      const landing = POOL[run % POOL.length];
      const seq = frameSequence(POOL, 14, landing, rng);
      expect(seq).toHaveLength(14);
      expect(seq[seq.length - 1]).toBe(landing);
      seq.slice(1).forEach((frame, i) => expect(frame.key).not.toBe(seq[i].key));
    }
  });

  it("still ends on the landing with a pool of one", () => {
    const only = item("solo");
    expect(frameSequence([only], 5, only, Math.random).at(-1)).toBe(only);
  });
});

/* ── The hook ──────────────────────────────────────────────────────── */

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));

function Harness({
  speakerCurrent = null,
  showCurrent = null,
  holdSpeaker = false,
  reduced = false,
  onDone,
}: {
  speakerCurrent?: string | null;
  showCurrent?: string | null;
  holdSpeaker?: boolean;
  reduced?: boolean;
  onDone: (landed: ShuffleLanding) => void;
}) {
  const shuffle = useShuffle(onDone);
  return (
    <>
      <span data-testid="speaker">{shuffle.frames.speaker?.key ?? "-"}</span>
      <span data-testid="show">{shuffle.frames.show?.key ?? "-"}</span>
      <span data-testid="landed">{`${shuffle.landed.speaker}/${shuffle.landed.show}`}</span>
      <span data-testid="running">{String(shuffle.running)}</span>
      <button
        onClick={() =>
          shuffle.start(
            {
              speaker: holdSpeaker ? undefined : { items: POOL, currentKey: speakerCurrent },
              show: { items: POOL, currentKey: showCurrent },
            },
            { reduced, rng: seeded(5) }
          )
        }
      >
        go
      </button>
      <button onClick={shuffle.cancel}>stop</button>
    </>
  );
}

const text = (id: string) => screen.getByTestId(id).textContent;

describe("useShuffle", () => {
  it("flickers both sides, lands the speaker first, and commits both once the show lands", () => {
    const onDone = jest.fn();
    render(<Harness speakerCurrent="a" showCurrent="b" onDone={onDone} />);
    fireEvent.click(screen.getByText("go"));

    // Something is in both sockets straight away: the press answers at once.
    expect(text("running")).toBe("true");
    expect(text("speaker")).not.toBe("-");
    expect(text("show")).not.toBe("-");

    const seen = new Set<string>();
    for (let t = 0; t < SHUFFLE_SPEAKER_MS - 50; t += 50) {
      advance(50);
      seen.add(text("speaker")!);
    }
    // It rotated through several options, not a single swap.
    expect(seen.size).toBeGreaterThanOrEqual(3);
    expect(text("landed")).toBe("false/false");

    advance(60); // past the speaker's landing
    expect(text("landed")).toBe("true/false");
    const speakerLanding = text("speaker");
    expect(onDone).not.toHaveBeenCalled();

    advance(SHUFFLE_SHOW_MS - SHUFFLE_SPEAKER_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
    const landed = onDone.mock.calls[0][0] as ShuffleLanding;
    expect(landed.speaker?.key).toBe(speakerLanding);
    expect(landed.speaker?.key).not.toBe("a");
    expect(landed.show?.key).not.toBe("b");
    // Back to rest: the sockets show the real picks from here.
    expect(text("running")).toBe("false");
    expect(text("speaker")).toBe("-");
  });

  it("leaves a held side alone and spins only the other", () => {
    const onDone = jest.fn();
    render(<Harness holdSpeaker showCurrent="b" onDone={onDone} />);
    fireEvent.click(screen.getByText("go"));
    expect(text("speaker")).toBe("-");
    advance(SHUFFLE_SINGLE_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
    const landed = onDone.mock.calls[0][0] as ShuffleLanding;
    expect(landed.speaker).toBeNull();
    expect(landed.show?.key).not.toBe("b");
  });

  it("lands at once, with no flicker, under reduced motion", () => {
    const onDone = jest.fn();
    render(<Harness reduced onDone={onDone} />);
    fireEvent.click(screen.getByText("go"));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(text("running")).toBe("false");
  });

  it("does nothing once cancelled", () => {
    const onDone = jest.fn();
    render(<Harness onDone={onDone} />);
    fireEvent.click(screen.getByText("go"));
    fireEvent.click(screen.getByText("stop"));
    advance(SHUFFLE_SHOW_MS + 500);
    expect(onDone).not.toHaveBeenCalled();
    expect(text("running")).toBe("false");
  });

  it("ignores a second press while a shuffle is running", () => {
    const onDone = jest.fn();
    render(<Harness onDone={onDone} />);
    fireEvent.click(screen.getByText("go"));
    advance(300);
    fireEvent.click(screen.getByText("go"));
    advance(SHUFFLE_SHOW_MS + 500);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
