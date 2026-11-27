import { logTotal as sharedLogTotal, timedQuery as sharedTimedQuery } from "@/app/_shared/lib/timing";

/**
 * This route's timing lines: `[nomination:q]` / `[nomination:total]`,
 * each carrying the pair's slugs. The mechanics are `app/_shared/lib/timing.ts`;
 * this wrapper only fills in the page keyword so loaders pass the slugs alone.
 */

export type NominationLogContext = {
  slug: string;
  nomineeSlug: string;
};

export function timedQuery<T>(label: string, promise: PromiseLike<T>, ctx: NominationLogContext): Promise<T> {
  return sharedTimedQuery(label, promise, { page: "nomination", ...ctx });
}

export function logTotal(ctx: NominationLogContext, reason: string, elapsedMs: number): void {
  sharedLogTotal({ page: "nomination", ...ctx }, reason, elapsedMs);
}
