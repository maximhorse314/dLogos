import { timedQuery as sharedTimedQuery } from "@/app/_shared/lib/timing";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";

/**
 * This route's timing lines: `[profile:q]`, each carrying the slug from the URL. The mechanics
 * are `app/_shared/lib/timing.ts`.
 */

export type ProfileLogContext = { slug: string };

export function timedQuery<T>(label: string, promise: PromiseLike<T>, ctx: ProfileLogContext): Promise<T> {
  return sharedTimedQuery(label, promise, { page: "profile", ...ctx });
}

/** The catch half of a degrading loader: Next's own errors pass (docs/playbooks/caching.md §1),
 *  anything else is logged and becomes `fallback`. */
export function degradeTo<T>(label: string, fallback: T, ctx: Record<string, unknown>) {
  return (error: unknown): T => {
    rethrowNextErrors(error);
    console.error(`[profile] ${label} failed`, { ...ctx, error });
    return fallback;
  };
}
