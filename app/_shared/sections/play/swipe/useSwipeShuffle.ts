import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { frameSequence, frameTimes, pickLanding } from "@/app/(standalone)/nominate/_components/hooks/shuffle";
import type { SwipeRoom } from "@/lib/swipe/types";

/** How long the top card spins before it lands: the nominate flow's single-reel length. */
export const SHUFFLE_MS = 1600;
/** The beat the landed card holds before it becomes the deck's top card. */
const SETTLE_MS = 260;

export interface ShuffleState {
  /** The room the spinning card shows right now; null when nothing is spinning. */
  frame: SwipeRoom | null;
  /** How long this frame stays up, so the card can blur the fast ones and sharpen into the landing. */
  frameMs: number;
  landed: boolean;
}

const IDLE: ShuffleState = { frame: null, frameMs: 0, landed: false };

/**
 * Shuffle, the way Spin does it: the top card flickers through other nominations, slowing as it goes, and lands on
 * one at random. The timing is the nominate flow's (`frameTimes`, `frameSequence`, `pickLanding` in
 * prototypes/nominate/components/shuffle.ts), so the two shuffles feel the same.
 *
 * The landing is chosen up front, so its pictures load during the spin. Every step is a timer, never an
 * animation's end, which a hidden tab pauses (g50).
 */
export function useSwipeShuffle(onLanded: (room: SwipeRoom) => void) {
  const [state, setState] = useState<ShuffleState>(IDLE);
  const timers = useRef<number[]>([]);
  const running = useRef(false);
  const onLandedRef = useRef(onLanded);
  useLayoutEffect(() => {
    onLandedRef.current = onLanded;
  });

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  /**
   * Spin over `pool` (the cards still ahead), never landing on `currentId`. Rooms with a photo are preferred, so
   * the flicker reads as faces. Returns the landing, or null when there is nothing else to land on.
   */
  const start = useCallback((pool: SwipeRoom[], currentId: string | null, reduced: boolean): SwipeRoom | null => {
    if (running.current) return null;
    const withPhoto = pool.filter((r) => r.guestImage);
    const source = withPhoto.filter((r) => r.id !== currentId).length >= 3 ? withPhoto : pool;
    const keyed = source.map((room) => ({ key: room.id, room }));
    const landing = pickLanding(keyed, currentId, Math.random);
    if (!landing) return null;

    if (reduced) {
      onLandedRef.current(landing.room);
      return landing.room;
    }

    const times = frameTimes(SHUFFLE_MS);
    const frames = frameSequence(keyed, times.length, landing, Math.random).map((f) => f.room);
    for (const r of frames.slice(-8)) if (r.guestImage) new Image().src = r.guestImage;
    if (landing.room.showImage) new Image().src = landing.room.showImage;

    running.current = true;
    setState({ frame: frames[0], frameMs: times[1] ?? SHUFFLE_MS, landed: false });
    times.forEach((at, i) => {
      if (i === 0) return;
      const last = i === times.length - 1;
      timers.current.push(
        window.setTimeout(() => {
          setState({ frame: frames[i], frameMs: last ? SETTLE_MS : (times[i + 1] ?? at) - at, landed: last });
        }, at)
      );
    });
    timers.current.push(
      window.setTimeout(() => {
        running.current = false;
        timers.current = [];
        onLandedRef.current(landing.room);
        setState(IDLE);
      }, SHUFFLE_MS + SETTLE_MS)
    );
    return landing.room;
  }, []);

  return { ...state, spinning: state.frame !== null, start };
}
