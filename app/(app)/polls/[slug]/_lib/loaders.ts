import { cache } from "react";
import { isValidPollSlug, type Poll } from "@/services/polls";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { timedQuery } from "@/app/_shared/lib/timing";
import { livePollPageNumbers, pollBySlugCached, relatedPollsCached, viewerPollPageVotes, type PollNumbers } from "@/app/_shared/sections/polls/reads";
import { inWave2 } from "@/app/_shared/lib/waves";

/**
 * THE POLL PERMALINK'S READS, `cache()`-wrapped, primitives only, every one keyed by the route's slug
 * and one statement (`services/polls`), so none waits for another's answer: `startPageReads`
 * (`firstWave.ts`) starts the gate in wave 1 and the rest once it has settled (`inWave2`); each region
 * awaits only its own.
 *
 * - **The gate is the poll** (`pollBySlugCached`, daily tier): the 404, the `<head>` and the regions
 *   that show the poll. `missing` exactly when no public poll has the slug (a malformed slug never
 *   can); a failed read is `unavailable`, never a 404.
 * - **Related**: up to three other polls on the same subject, by the poll's slug, daily tier;
 *   degrades to none.
 * - **Live numbers** (per request): the current counts of the poll and its related polls.
 * - **The viewer's votes** (per request, the viewer hole): a signed-in viewer's own votes on them.
 */

export type PollGate = { kind: "ok"; poll: Poll } | { kind: "missing" } | { kind: "unavailable" };

const NO_NUMBERS: PollNumbers = { counts: {}, votes: {} };

const log = (slug: string) => ({ page: "poll", slug });

export const loadPollGate = cache(async (slug: string): Promise<PollGate> => {
  if (!isValidPollSlug(slug)) return { kind: "missing" };
  try {
    const read = await timedQuery("gate", pollBySlugCached(slug), log(slug));
    if (!read) return { kind: "unavailable" };
    return read.poll ? { kind: "ok", poll: read.poll } : { kind: "missing" };
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[poll] gate read failed", { slug, error });
    return { kind: "unavailable" };
  }
});

export const loadRelated = cache(async (slug: string): Promise<Poll[]> => {
  if (!isValidPollSlug(slug)) return [];
  try {
    return (await inWave2(() => timedQuery("related", relatedPollsCached(slug), log(slug)))) ?? [];
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[poll] related failed", { slug, error });
    return [];
  }
});

/**
 * The current counts, read as soon as it is asked: request time only (an uncached read a prerender
 * started would be aborted with it). `startPageReads` asks on a request render, the live hole after
 * `connection()`. Degrades to none (the cards keep the cached counts).
 */
export const loadPollLive = cache(async (slug: string): Promise<PollNumbers> => {
  if (!isValidPollSlug(slug)) return NO_NUMBERS;
  try {
    return await inWave2(() => timedQuery("live", livePollPageNumbers(slug), log(slug)));
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[poll] live numbers failed", { slug, error });
    return NO_NUMBERS;
  }
});

/** A signed-in viewer's own votes on the page's polls (the viewer hole). Degrades to none known. */
export const loadViewerVotes = cache(async (slug: string, profileId: string): Promise<Record<string, string>> => {
  if (!isValidPollSlug(slug)) return {};
  try {
    return await timedQuery("viewer", viewerPollPageVotes(slug, profileId), log(slug));
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[poll] viewer votes failed", { slug, error });
    return {};
  }
});
