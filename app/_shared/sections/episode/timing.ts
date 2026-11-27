import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { timedQuery as sharedTimedQuery } from "@/app/_shared/lib/timing";

/**
 * This route's timing lines: `[episode:q]`, each
 * carrying the podcast and episode slugs. The mechanics are `app/_shared/lib/timing.ts`.
 */

export type EpisodeLogContext = { slug: string; episode: string };

export function timedQuery<T>(label: string, promise: PromiseLike<T>, ctx: EpisodeLogContext): Promise<T> {
  return sharedTimedQuery(label, promise, { page: "episode", ...ctx });
}

/** A section read that degrades to its empty shape on failure (logged), so one failing section renders empty, never a 500. */
export function degrade<T>(label: string, promise: PromiseLike<T>, empty: T, ctx: EpisodeLogContext): Promise<T> {
  return timedQuery(label, promise, ctx).catch((error: unknown) => {
    rethrowNextErrors(error);
    console.error(`[episode] ${label} failed`, { ...ctx, error });
    return empty;
  });
}
