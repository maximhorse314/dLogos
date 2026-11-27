/**
 * Per-query timing for App Router loaders.
 *
 * `lib/ssrTiming.ts`'s `timed()` accumulates into one shared object that a
 * single synchronous `getServerSideProps` logs once at the end. An App Router
 * route has no such moment — loaders are independently `cache()`-called from
 * wherever a section awaits them, resolving at different times as the response
 * streams — so each query logs itself the instant it settles.
 *
 * `bytes` is carried on every line because the measured finding is that these
 * pages are payload-bound, not query-bound — a timing without a size next to it
 * is what got the nomination page mis-diagnosed the first time
 * (docs/architecture/app-router-performance.md).
 *
 * `ctx.page` names the route in the log keyword (`[<page>:q]`); every other
 * field is echoed on the line. Pages keep a thin wrapper that fills `page` so
 * their call sites pass only their identifying slugs.
 */

export type LogContext = { page: string } & Record<string, string | number | null | undefined>;

/** A deploy's prerender is not a request: its reads are not logged (they flooded `next build`). */
const building = () => process.env.NEXT_PHASE === "phase-production-build";

/** Best-effort payload size. A value that can't be stringified logs `-1`
 *  rather than throwing — a timing line must never be the thing that breaks
 *  the request. */
function payloadBytes(value: unknown): number {
  try {
    return JSON.stringify(value)?.length ?? 0;
  } catch {
    return -1;
  }
}

/**
 * Wraps a promise, logs `[<page>:q]` with `{…ctx, label, ms, bytes}` the
 * instant it settles, and resolves/rejects exactly as the original would.
 */
export function timedQuery<T>(label: string, promise: PromiseLike<T>, ctx: LogContext): Promise<T> {
  const { page, ...rest } = ctx;
  const start = performance.now();
  return Promise.resolve(promise).then(
    (value) => {
      const ms = Math.round(performance.now() - start);
      if (!building()) console.log(`[${page}:q]`, JSON.stringify({ ...rest, label, ms, bytes: payloadBytes(value) }));
      return value;
    },
    (error) => {
      const ms = Math.round(performance.now() - start);
      if (!building()) console.log(`[${page}:q]`, JSON.stringify({ ...rest, label, ms, bytes: -1, error: true }));
      throw error;
    },
  );
}

/** The one total line per request, emitted on every exit path — a 404 and a
 *  hidden-page short-circuit are real, timeable outcomes too. */
export function logTotal(ctx: LogContext, reason: string, elapsedMs: number): void {
  const { page, ...rest } = ctx;
  if (building()) return;
  console.log(`[${page}:total]`, JSON.stringify({ ...rest, reason, elapsedMs }));
}

/** Elapsed milliseconds since the call, for a request's `logTotal` line. */
export function stopwatch(): () => number {
  const start = performance.now();
  return () => Math.round(performance.now() - start);
}
