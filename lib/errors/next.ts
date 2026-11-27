import { unstable_rethrow } from "next/navigation";
import { isPrerenderAbort } from "./signals";

export { isPrerenderAbort };

/**
 * First line of every catch at a Next boundary (a loader, `toEnvelope`, `toResponse`): Next's own
 * control-flow errors (`notFound()`, `redirect()`, dynamic usage, a prerender's abort) pass through
 * instead of being logged as failures (docs/playbooks/caching.md §1). The only `lib/errors` module
 * that imports `next`: framework-free code uses `isFrameworkSignal` (`./signals`).
 */
export function rethrowNextErrors(error: unknown): void {
  unstable_rethrow(error);
  if (isPrerenderAbort(error)) throw error;
}
