import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import type { TeaserNomination } from "@/services/discovery/teaserTypes";

/**
 * One pairing the empty sockets can show together: a real nomination, so the
 * "Vote now" offered alongside it votes on something that exists. Image URLs
 * are already render-ready.
 */
export interface TeaserPair {
  key: string;
  speakerSrc: string;
  showSrc: string;
  speakerName: string;
  showName: string;
  /** The nomination behind the pair, for the host's "Vote now". */
  nomination?: TeaserNomination;
}

/** How long the "?" holds on its own before the next pair fades in. */
export const TEASER_QUESTION_MS = 1400;
/**
 * The very first "?" holds longer: the empty sockets are the invitation, so a
 * visitor sees "pick a speaker, pick a show" before any suggestion shows up.
 */
export const TEASER_FIRST_QUESTION_MS = 3200;
/**
 * The pair mounts (or swaps src) at opacity 0 and only turns on this much
 * later. Mounting it already "on" would pop it in: a freshly mounted element
 * has no before-state for the opacity transition to start from.
 */
export const TEASER_MOUNT_MS = 60;
/** One fade, in or out. Slow on purpose: this is ambient, not a carousel. */
export const TEASER_FADE_MS = 1200;
/**
 * How long a pair (and its "Vote now") holds at full strength. At least 4s by
 * request, so there is time to read the pair and press the button.
 */
export const TEASER_HOLD_MS = 4500;
/** A slow host must not stall the rotation forever. */
const PRELOAD_TIMEOUT_MS = 4000;
/** How often a held pair checks whether it has been let go. */
const HOLD_POLL_MS = 250;

function preload(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image();
    const timer = window.setTimeout(() => resolve(false), PRELOAD_TIMEOUT_MS);
    image.onload = () => {
      window.clearTimeout(timer);
      resolve(image.naturalWidth > 0);
    };
    image.onerror = () => {
      window.clearTimeout(timer);
      resolve(false);
    };
    image.src = src;
  });
}

/** A shuffled copy (Fisher-Yates), so every visit starts somewhere else. */
export function shuffledPairs(pairs: TeaserPair[], random: () => number = Math.random): TeaserPair[] {
  const out = pairs.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface TeaserRotation {
  /** The pair on screen (or fading out), null before the first one. */
  current: TeaserPair | null;
  /** True while the pair is in or fully in; false while the "?" shows. */
  visible: boolean;
  /**
   * Keep the current pair up past its hold, while a pointer or focus is on
   * its "Vote now": fading the pair out from under someone about to press
   * the button would have them vote on whatever came next.
   */
  hold: (held: boolean) => void;
}

/**
 * One rotation for BOTH sockets and the button, so all three change together:
 * the "?" holds alone, the pair fades in, holds, fades back out to the "?",
 * then the next pair. The "?" is the resting state on the server and on the
 * first client render, so nothing here can mismatch on hydration.
 *
 * Every step runs on a timer, never on transitionend or animationend: those
 * never fire in a hidden tab, and the rotation would stall there (g50). Both
 * images are preloaded before a pair fades in, and a pair with either image
 * failing is skipped rather than shown half blank.
 */
export function useTeaserRotation(
  pairs: TeaserPair[],
  /** Injectable for tests; a real visit gets a fresh random order. */
  random: () => number = Math.random
): TeaserRotation {
  const [current, setCurrent] = useState<TeaserPair | null>(null);
  const [visible, setVisible] = useState(false);
  const held = useRef(false);

  useEffect(() => {
    if (pairs.length === 0) return;
    let cancelled = false;
    let timer: number | undefined;
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        timer = window.setTimeout(resolve, ms);
      });

    // Shuffled here, in the effect, never during render: the server and the
    // first client render both show the "?", so a random order cannot
    // mismatch on hydration.
    const order = shuffledPairs(pairs, random);

    void (async () => {
      let index = 0;
      let misses = 0;
      let first = true;
      while (!cancelled) {
        await wait(first ? TEASER_FIRST_QUESTION_MS : TEASER_QUESTION_MS);
        first = false;
        if (cancelled) return;
        const pair = order[index];
        const loaded = await Promise.all([preload(pair.speakerSrc), preload(pair.showSrc)]);
        if (cancelled) return;
        if (loaded.every(Boolean)) {
          misses = 0;
          setCurrent(pair);
          await wait(TEASER_MOUNT_MS);
          if (cancelled) return;
          setVisible(true);
          await wait(TEASER_FADE_MS + TEASER_HOLD_MS);
          while (!cancelled && held.current) await wait(HOLD_POLL_MS);
          if (cancelled) return;
          setVisible(false);
          await wait(TEASER_FADE_MS);
          if (cancelled) return;
        } else if (++misses >= order.length) {
          // Nothing in the pool loads: stay on the "?".
          return;
        }
        index = (index + 1) % order.length;
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      // A new pool starts on the "?".
      setVisible(false);
    };
    // `random` is a test seam, fixed for a mount.
  }, [pairs]);

  const hold = useCallback((next: boolean) => {
    held.current = next;
  }, []);

  return { current, visible, hold };
}

/**
 * The fade duration for the CSS, from the same constant the timers use. A
 * string, not a number: a numeric custom property in a React style is dropped
 * on the client and breaks hydration (g82).
 */
export const TEASER_FADE_STYLE = { "--tease-fade": `${TEASER_FADE_MS}ms` } as CSSProperties;

/**
 * What sits in an empty socket: the "?", plus this side's image of the
 * rotating pair when there is one. Presentational; `useTeaserRotation` decides.
 */
export function TeaserLayer({ src, visible }: { src: string | null; visible: boolean }) {
  return (
    <>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          aria-hidden="true"
          className={visible ? `${s.socketTease} ${s.socketTeaseOn}` : s.socketTease}
          style={TEASER_FADE_STYLE}
        />
      ) : null}
      <span
        className={visible ? `${s.socketQ} ${s.socketQAway}` : s.socketQ}
        style={src ? TEASER_FADE_STYLE : undefined}
        aria-hidden="true"
      >
        ?
      </span>
    </>
  );
}
