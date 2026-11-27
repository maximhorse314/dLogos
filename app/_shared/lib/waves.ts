import { cache } from "react";

/**
 * TWO WAVES PER REQUEST (docs/playbooks/services.md §4, "Two waves"). Wave 1 is the top of the page: the
 * statement that paints the hero and the frame (the gate / entity), which the page's first wave starts
 * with `startWave1`. Every other read of the page goes through `inWave2`: it starts once wave 1 has
 * SETTLED, answered or failed (a failed gate never stops wave 2, and never holds it past wave 1), on the
 * connections wave 1 opened. Measured on the podcast page (warm visits, n = 48 each): the gate alone
 * answered in 94 ms instead of 184 ms beside its five siblings, the hero painted 128 ms sooner, the last
 * region unchanged.
 *
 * The barrier is per request (React `cache()`), so only a render whose page started a wave 1 waits: a
 * Server Action re-rendering a section, a test calling a loader alone or a `"use cache"` body (its own
 * `cache()` scope) starts at once. Live (uncached) reads keep their own rule (`inRequestRender()`,
 * `renderKind.ts`): `inWave2` only decides when a read starts, never whether.
 */
export interface WaveSlot {
  wave1: Promise<void> | null;
}

const noop = () => undefined;

/** The waves over a slot (one per request in the app; a plain object in a unit test). */
export function createWaves(slot: () => WaveSlot) {
  /** When this request's wave 1 has settled; at once when the page started none. Never rejects. */
  const afterWave1 = (): Promise<void> => slot().wave1 ?? Promise.resolve();
  return {
    /**
     * Starts a wave-1 read (the page's first wave calls it, once per request, for the top's statements) and
     * makes it part of the request's barrier. Returns the read's own promise.
     */
    startWave1<T>(read: () => PromiseLike<T> | T): Promise<T> {
      const started = new Promise<T>((resolve) => resolve(read()));
      const s = slot();
      const settled = started.then(noop, noop);
      s.wave1 = s.wave1 ? Promise.all([s.wave1, settled]).then(noop) : settled;
      return started;
    },
    afterWave1,
    /** Starts `read` once this request's wave 1 has settled (at once when there is none). */
    inWave2<T>(read: () => PromiseLike<T> | T): Promise<T> {
      return afterWave1().then(read);
    },
  };
}

const requestSlot = cache((): WaveSlot => ({ wave1: null }));

export const { startWave1, afterWave1, inWave2 } = createWaves(requestSlot);
