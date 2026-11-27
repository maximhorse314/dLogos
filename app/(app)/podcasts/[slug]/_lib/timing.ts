import { timedQuery as sharedTimedQuery } from "@/app/_shared/lib/timing";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";

/**
 * This route's timing lines: `[podcast:q]`, each carrying the podcast slug. The mechanics are
 * `app/_shared/lib/timing.ts`.
 */

export type PodcastLogContext = { slug: string };

export function timedQuery<T>(label: string, promise: PromiseLike<T>, ctx: PodcastLogContext): Promise<T> {
  return sharedTimedQuery(label, promise, { page: "podcast", ...ctx });
}

/** The catch half of a degrading loader: Next's own errors pass (docs/playbooks/caching.md §1),
 *  anything else is logged and becomes `fallback`. */
export function degradeTo<T>(label: string, fallback: T, ctx: Record<string, unknown>) {
  return (error: unknown): T => {
    rethrowNextErrors(error);
    console.error(`[podcast] ${label} failed`, { ...ctx, error });
    return fallback;
  };
}
