// Per-request Server-Timing capture for getServerSideProps.
//
// Why this exists: external measurement (curl TTFB, Vercel's function duration) can
// only see gSSP as one opaque number. Wrapping each RPC call in `timed()` attributes
// that number to the actual RPC, which is what caught that a "slow" bundle RPC was
// actually fine and the cost was network round trips (see
// docs/architecture/nomination-page-ssr.md). Guessing at the split from outside the
// process is how that got mis-diagnosed the first time — don't repeat that mistake by
// removing this and estimating again.

export type SsrTimings = Record<string, number>;

/**
 * Wraps a promise (or PostgREST/RPC thenable) to record its duration in `timings`
 * under `label`, without altering its resolved value or rejection. Safe inside
 * `Promise.allSettled` — the wrapped promise still fulfills/rejects exactly as the
 * original would.
 */
export function timed<T>(
  label: string,
  promise: PromiseLike<T>,
  timings: SsrTimings,
): Promise<T> {
  const start = performance.now();
  return Promise.resolve(promise).then(
    (value) => {
      timings[label] = Math.round(performance.now() - start);
      return value;
    },
    (error) => {
      timings[label] = Math.round(performance.now() - start);
      throw error;
    },
  );
}

/** Formats accumulated timings as a `Server-Timing` header value. */
export function serverTimingHeader(timings: SsrTimings): string {
  return Object.entries(timings)
    .map(([label, ms]) => `${label};dur=${ms}`)
    .join(", ");
}
