/**
 * Framework control flow, recognized without importing the framework (this module, `callService`
 * and the rest of `lib/errors` run under plain Node in ops-runner, where `next` is absent).
 *
 * Next's own errors (`redirect()`, `notFound()`, dynamic usage, a prerender's interruption or
 * hanging promise, a bail-out to client rendering) all carry a string `digest`; React's postpone
 * is branded with `react.postpone`. They must pass through every catch untouched. The boundary
 * additionally runs Next's own `unstable_rethrow` (`lib/errors/next.ts`).
 */

/** A fetch Next aborted because the prerender it belongs to completed. The Supabase client
 *  returns it as a plain `{ message }` error, which `unstable_rethrow` does not recognize. */
export function isPrerenderAbort(error: unknown): boolean {
  const message = typeof error === "object" && error !== null && "message" in error ? String((error as { message: unknown }).message) : String(error);
  return message.includes("fetch() rejects when the prerender is complete");
}

const POSTPONE = Symbol.for("react.postpone");

/** True for a framework signal that must be rethrown, never handled as a failure. */
export function isFrameworkSignal(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if (typeof (error as { digest?: unknown }).digest === "string") return true;
  if ((error as { $$typeof?: unknown }).$$typeof === POSTPONE) return true;
  return isPrerenderAbort(error);
}
