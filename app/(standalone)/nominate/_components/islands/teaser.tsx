"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import s from "../nominate.module.css";

/**
 * THE LANDING HERO'S SOCKET TEASER — `prototypes/nominate/components/SocketTeaser.tsx`,
 * copied for the App Router picker (the Pages module is only rendered by the
 * Pages `PairStage`). While both sockets are empty they fade through real
 * nominations, each with a "Vote now" that opens the flow on that pair.
 *
 * Every step runs on a timer, never on transitionend (a hidden tab never fires
 * it, g50). Both images are preloaded before a pair fades in; a pair with
 * either image failing is skipped. The "?" is the resting state on the server
 * and the first client render, so nothing here can mismatch on hydration.
 */

export interface TeaserPair {
  key: string;
  speakerSrc: string;
  showSrc: string;
  speakerName: string;
  showName: string;
  /** The flow on this pair, built on the server: the step after the vote with no pledge offer (Shape, by the door)… */
  voteHref: string;
  /** …and with one (Pledge). The page's offers (`useTeaserOffer`) pick one. */
  pledgeHref: string;
  /** The pair's key in the page's offers (`app/_shared/lib/pledgeOffers.ts` `offerKey`). */
  offerKey: string;
  /** `landing.ctaClicked` properties for its Vote now (the Pages hero's). */
  trackProps: Record<string, unknown>;
}

/*
 * THE TEASER PAIRS' PLEDGE OFFERS. The teaser is built at deploy; whether a vote on a pair goes on
 * to Pledge is content-tier data, so the page publishes it from a hole of its own (`TeaserOffers`,
 * `VoteStep.tsx`), once, and each Vote now links the step the server opens (no redirect through the
 * door). Until then the Vote now pends. A pair the page's answer does not name links the door.
 */
let teaserOffers: Map<string, boolean> | null = null;
const offerListeners = new Set<() => void>();

const subscribeOffers = (listener: () => void) => {
  offerListeners.add(listener);
  return () => offerListeners.delete(listener);
};

/** The page's offers for its teaser pairs, `[offerKey, offered]`, from `TeaserOffers`. */
export function PublishTeaserOffers({ offers }: { offers: [string, boolean][] }) {
  useEffect(() => {
    teaserOffers = new Map(offers);
    offerListeners.forEach((listener) => listener());
  }, [offers]);
  return null;
}

/** A teaser pair's offer: undefined until the page publishes its offers, false for a pair they do not name. */
export function useTeaserOffer(key: string | null): boolean | undefined {
  return useSyncExternalStore(
    subscribeOffers,
    () => (key === null || teaserOffers === null ? undefined : (teaserOffers.get(key) ?? false)),
    () => undefined,
  );
}

export const TEASER_QUESTION_MS = 1400;
export const TEASER_FIRST_QUESTION_MS = 3200;
export const TEASER_MOUNT_MS = 60;
export const TEASER_FADE_MS = 1200;
export const TEASER_HOLD_MS = 4500;
const PRELOAD_TIMEOUT_MS = 4000;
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

function shuffled<T>(items: T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface TeaserRotation {
  current: TeaserPair | null;
  visible: boolean;
  hold: (held: boolean) => void;
}

const NO_PAIRS: TeaserPair[] = [];

/** One rotation for both sockets and the button, so all three change together. */
export function useTeaserRotation(pairs: TeaserPair[] = NO_PAIRS): TeaserRotation {
  const [current, setCurrent] = useState<TeaserPair | null>(null);
  const [visible, setVisible] = useState(false);
  const held = useRef(false);

  useEffect(() => {
    if (pairs.length === 0) return undefined;
    let cancelled = false;
    let timer: number | undefined;
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        timer = window.setTimeout(resolve, ms);
      });
    // Shuffled here, never during render: server and first client render both show the "?".
    const order = shuffled(pairs);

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
          return;
        }
        index = (index + 1) % order.length;
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      setVisible(false);
    };
  }, [pairs]);

  const hold = useCallback((next: boolean) => {
    held.current = next;
  }, []);

  return { current, visible, hold };
}

/** A string, not a number: a numeric custom property in a React style is dropped on the client (g82). */
export const TEASER_FADE_STYLE = { "--tease-fade": `${TEASER_FADE_MS}ms` } as CSSProperties;

/** What sits in an empty socket: the "?", plus this side's image of the rotating pair. */
export function TeaserLayer({ src, visible }: { src: string | null; visible: boolean }) {
  return (
    <>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- an optimizer URL (optimizedImageSrc, VoteStep.tsx), preloaded by the rotation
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
