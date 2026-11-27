import { cache } from "react";
import { cacheLife } from "next/cache";
import { FEATURED_DOMAINS } from "@/constants/categories";
import { PODCASTS_INDEX_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import type { BrowsePodcast } from "@/lib/browse/types";
import type { ExploreNomination, ExploreTag } from "@/lib/explore/types";
import type { RankedPodcast, SiteTotals } from "@/services/discovery";
import { emergingPodcasts, rankedPodcasts, siteTotals } from "@/app/_shared/lib/discovery";
import { nominationCard, podcastCard, rankingsWithMoney } from "@/app/_shared/lib/browseCards";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";

/**
 * /PODCASTS' READS, built at deploy (`cacheLife("deploy")`, docs/playbooks/caching.md §4). Each is
 * `cache()`d around a `"use cache"` body; the cards' counts are live holes (`live.tsx`).
 *
 * - `loadTotals`: the hero's counters.
 * - `loadPool`: the all-time top shows with their 30-day counts and categories (the grid and
 *   the domain shelves).
 * - `loadEmerging`: the curated up-and-coming rotation (`featured_index`).
 * - `loadCloser`: the closer's pairs, with their money in the same statement (`rankingsWithMoney`).
 */

const read = createDeployRead("podcasts");
const LOG = { page: "podcasts" };
const ZERO_TOTALS: SiteTotals = { podcasts: 0, speakers: 0, nominations: 0, votes: 0, profiles: 0 };

async function totalsCached(): Promise<SiteTotals | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("totals", siteTotals, LOG);
}

export const loadTotals = cache(() => read("totals", () => totalsCached(), ZERO_TOTALS));

async function poolCached(): Promise<PodcastPool | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("pool", readPool, LOG);
}

export type PodcastPool = { podcasts: BrowsePodcast[]; tags: ExploreTag[] };

/** The pool's ranking (`services/discovery` `rankPodcasts`): the all-time top shows, with their 30-day counts. */
export const POOL_QUERY = { sort: "votes", windowDays: 30, limit: LIMITS.gridPool } as const;

/** The ranked shows as the grid and the shelves read them, with the fixed domain order's real counts (they pick the shelves). */
export function toPodcastPool(rows: RankedPodcast[]): PodcastPool {
  const podcasts = rows.map(podcastCard);
  const tags = FEATURED_DOMAINS.map((domain) => ({ slug: domain, label: domain, count: podcasts.filter((p) => p.domains.includes(domain)).length }));
  return { podcasts, tags };
}

async function readPool(): Promise<PodcastPool> {
  return toPodcastPool(await rankedPodcasts(POOL_QUERY));
}

export const loadPool = cache(() => read("pool", () => poolCached(), { podcasts: [] as BrowsePodcast[], tags: [] as ExploreTag[] }));

async function emergingCached(): Promise<BrowsePodcast[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("emerging", async () => (await emergingPodcasts({ limit: LIMITS.emerging, windowDays: 30 })).map(podcastCard), LOG);
}

export const loadEmerging = cache(() => read("emerging", () => emergingCached(), [] as BrowsePodcast[]));

async function closerCached(): Promise<ExploreNomination[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("closer", readCloser, LOG);
}

async function readCloser(): Promise<ExploreNomination[]> {
  const {
    ranked: { rows },
    money,
  } = await rankingsWithMoney({ rows: { limit: LIMITS.closer } });
  return rows.map((n) => nominationCard(n, money));
}

export const loadCloser = cache(() => read("closer", () => closerCached(), [] as ExploreNomination[]));
