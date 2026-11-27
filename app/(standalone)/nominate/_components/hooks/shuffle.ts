import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Side } from "@/lib/nominate/logic";

/**
 * Shuffle for the pair stage: both sockets flicker through the rails' own
 * speakers and shows, slowing as they go, then land on a real pick. Borrowed
 * from Spin (PR #2236), where the left reel lands first and the right one a
 * beat later. A locked side sits still while the other one spins.
 */

/** Both sides spinning: the speaker lands here... */
export const SHUFFLE_SPEAKER_MS = 1400;
/** ...and the show a beat later. The shuffle commits at this moment. */
export const SHUFFLE_SHOW_MS = 2200;
/** One side held: only the other spins, for this long. */
export const SHUFFLE_SINGLE_MS = 1600;
/** The first frame's length: fast enough to read as a spin. */
const FIRST_FRAME_MS = 50;
/** The last frame before the landing: a clear beat before it settles. */
const LAST_FRAME_MS = 280;

/** What a socket shows while it spins: render-ready, the rail's own tile. */
export interface ShuffleFrame {
  key: string;
  name: string;
  src: string;
  initials: string;
}

export type ShuffleLanding = Record<Side, ShuffleFrame | null>;

export interface ShuffleSideInput {
  items: ShuffleFrame[];
  /** The key in the socket now, which the shuffle must never land on again. */
  currentKey: string | null;
}

export type Rng = () => number;

/**
 * When each frame starts, from 0 to exactly `totalMs`, where the last frame
 * (the landing) goes up. The gaps grow geometrically from ~50ms to ~280ms, so
 * the flicker starts fast and visibly slows into the landing, then the whole
 * run is scaled to land on the clock.
 */
export function frameTimes(totalMs: number, firstMs = FIRST_FRAME_MS, lastMs = LAST_FRAME_MS): number[] {
  if (totalMs <= 0) return [0];
  const ratio = lastMs / firstMs;
  let gaps = [totalMs];
  for (let count = 2; count < 200; count += 1) {
    const growth = Math.pow(ratio, 1 / (count - 1));
    const raw = Array.from({ length: count }, (_, i) => firstMs * Math.pow(growth, i));
    const sum = raw.reduce((a, b) => a + b, 0);
    if (sum >= totalMs) {
      gaps = raw.map((gap) => (gap * totalMs) / sum);
      break;
    }
  }
  const times = [0];
  let at = 0;
  for (const gap of gaps) {
    at += gap;
    times.push(Math.round(at));
  }
  times[times.length - 1] = totalMs;
  return times;
}

/** A random option that is not the one already in the socket. Null: nothing new to land on. */
export function pickLanding<T extends { key: string }>(pool: T[], currentKey: string | null, rng: Rng): T | null {
  const options = pool.filter((p) => p.key !== currentKey);
  if (options.length === 0) return null;
  return options[Math.floor(rng() * options.length)] ?? options[0];
}

/**
 * The faces a spinning socket shows, one per frame, ending on the landing.
 * No face shows twice in a row, and the one before the landing is never the
 * landing itself, so the last change is always a real change.
 */
export function frameSequence<T extends { key: string }>(pool: T[], count: number, landing: T, rng: Rng): T[] {
  const out: T[] = [];
  let previous: string | null = null;
  for (let i = 0; i < count - 1; i += 1) {
    const lastBeforeLanding = i === count - 2;
    const options = pool.filter(
      (p) => p.key !== previous && !(lastBeforeLanding && p.key === landing.key)
    );
    const pick =
      options[Math.floor(rng() * options.length)] ??
      pool.find((p) => p.key !== landing.key) ??
      landing;
    out.push(pick);
    previous = pick.key;
  }
  out.push(landing);
  return out;
}

const SIDES: Side[] = ["speaker", "show"];
const NOTHING: ShuffleLanding = { speaker: null, show: null };
const NOT_LANDED: Record<Side, boolean> = { speaker: false, show: false };

export interface ShuffleControl {
  /** The frame each socket shows right now; null where the real pick shows. */
  frames: ShuffleLanding;
  /** Which spinning sides have already landed (the speaker lands first). */
  landed: Record<Side, boolean>;
  running: boolean;
  /**
   * Spin every side given (a missing side is held). Returns where each side
   * will land, chosen up front so the caller can preload those images during
   * the flicker, or null (and does nothing) when no side has anything new to
   * land on or a shuffle is already running. Every step runs on a timer,
   * never on transitionend or rAF, which stop in a hidden tab (g50).
   */
  start: (
    input: Partial<Record<Side, ShuffleSideInput>>,
    opts: { reduced: boolean; rng?: Rng }
  ) => ShuffleLanding | null;
  cancel: () => void;
}

export function useShuffle(
  onDone: (landed: ShuffleLanding) => void,
  onLand?: (side: Side) => void
): ShuffleControl {
  const [frames, setFrames] = useState<ShuffleLanding>(NOTHING);
  const [landed, setLanded] = useState<Record<Side, boolean>>(NOT_LANDED);
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);
  const timers = useRef<number[]>([]);
  // Latest callbacks, so a run that started renders ago commits against
  // today's state rather than the closure it began with.
  const onDoneRef = useRef(onDone);
  const onLandRef = useRef(onLand);
  useLayoutEffect(() => {
    onDoneRef.current = onDone;
    onLandRef.current = onLand;
  });

  const cancel = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    runningRef.current = false;
    setRunning(false);
    setFrames(NOTHING);
    setLanded(NOT_LANDED);
  }, []);

  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
    },
    []
  );

  const start = useCallback<ShuffleControl["start"]>((input, { reduced, rng = Math.random }) => {
    if (runningRef.current) return null;
    const landings: ShuffleLanding = { speaker: null, show: null };
    for (const side of SIDES) {
      const spec = input[side];
      if (spec) landings[side] = pickLanding(spec.items, spec.currentKey, rng);
    }
    const spinning = SIDES.filter((side) => landings[side] !== null);
    if (spinning.length === 0) return null;

    if (reduced) {
      onDoneRef.current(landings);
      return landings;
    }

    const totals: Record<Side, number> =
      spinning.length === 2
        ? { speaker: SHUFFLE_SPEAKER_MS, show: SHUFFLE_SHOW_MS }
        : { speaker: SHUFFLE_SINGLE_MS, show: SHUFFLE_SINGLE_MS };
    const end = Math.max(...spinning.map((side) => totals[side]));

    runningRef.current = true;
    setRunning(true);
    setLanded(NOT_LANDED);
    const first: ShuffleLanding = { speaker: null, show: null };

    for (const side of spinning) {
      const landing = landings[side] as ShuffleFrame;
      const times = frameTimes(totals[side]);
      const seq = frameSequence(input[side]!.items, times.length, landing, rng);
      first[side] = seq[0];
      times.forEach((at, i) => {
        if (i === 0) return;
        const isLanding = i === times.length - 1;
        timers.current.push(
          window.setTimeout(() => {
            setFrames((f) => ({ ...f, [side]: seq[i] }));
            if (isLanding) {
              setLanded((l) => ({ ...l, [side]: true }));
              onLandRef.current?.(side);
            }
          }, at)
        );
      });
    }
    // Something in every spinning socket on the press itself.
    setFrames(first);

    timers.current.push(
      window.setTimeout(() => {
        timers.current = [];
        runningRef.current = false;
        onDoneRef.current(landings);
        setRunning(false);
        setFrames(NOTHING);
        setLanded(NOT_LANDED);
      }, end)
    );
    return landings;
  }, []);

  return { frames, landed, running, start, cancel };
}
