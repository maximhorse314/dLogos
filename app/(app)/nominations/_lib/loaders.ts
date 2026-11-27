import { cache } from "react";
import { cacheLife } from "next/cache";
import { FEATURED_DOMAINS } from "@/constants/categories";
import { TRENDING_PERIOD_DAYS } from "@/constants/trending";
import { NOMINATIONS_INDEX_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import type { ExploreNomination, ExploreQuestionCard, ExploreTag, SortKey } from "@/lib/explore/types";
import { hottestNominationsQuery, type SiteTotals } from "@/services/discovery";
import { siteTotals, topQuestions } from "@/app/_shared/lib/discovery";
import { nominationCard, questionCard, rankingsWithMoney } from "@/app/_shared/lib/browseCards";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";

/**
 * /NOMINATIONS' READS, built at deploy (`cacheLife("deploy")`, docs/playbooks/caching.md §4). Each
 * is `cache()`d around a `"use cache"` body; the cards' counts are live holes (`live.tsx`).
 *
 * - `loadTotals`: the hero's counters.
 * - `loadPools`: one ranking per sort, each in its own order: trending (the site's trending
 *   ranking, `listHottestNominations` over `TRENDING_PERIOD_DAYS`, as the ⌘K "Trending" row),
 *   most voted (all time) and newest (latest first vote), with their money; the domain counts
 *   (which pick the shelves) are taken on the trending ranking. The grid, the shelves, the new
 *   rail and the closer read it. The three rankings and their money are one statement
 *   (`rankingsWithMoney`).
 * - `loadQuestions`: the questions rail.
 */

const read = createDeployRead("nominations");
const LOG = { page: "nominations" };
const ZERO_TOTALS: SiteTotals = { podcasts: 0, speakers: 0, nominations: 0, votes: 0, profiles: 0 };

async function totalsCached(): Promise<SiteTotals | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("totals", siteTotals, LOG);
}

export const loadTotals = cache(() => read("totals", () => totalsCached(), ZERO_TOTALS));

export interface NominationPools {
  trending: ExploreNomination[];
  most: ExploreNomination[];
  newest: ExploreNomination[];
  tags: ExploreTag[];
}

const EMPTY_POOLS: NominationPools = { trending: [], most: [], newest: [], tags: [] };

/** The ranking each sort shows. */
export const POOL_FOR_SORT: Record<SortKey, "trending" | "most" | "newest"> = { trending: "trending", most: "most", new: "newest" };

async function poolsCached(): Promise<NominationPools | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("pools", readPools, LOG);
}

/** The pools' rankings: trending (as the ⌘K "Trending" row), most voted, newest; their money covers all three. */
export const POOL_RANKINGS = {
  trending: hottestNominationsQuery({ recentDays: TRENDING_PERIOD_DAYS, limit: LIMITS.gridPool }),
  most: { limit: LIMITS.gridPool },
  newest: { limit: LIMITS.gridPool, sort: "newest" },
} as const;

async function readPools(): Promise<NominationPools> {
  const {
    ranked: { trending, most, newest },
    money,
  } = await rankingsWithMoney(POOL_RANKINGS);
  const cards = trending.map((n) => nominationCard(n, money));
  return {
    trending: cards,
    most: most.map((n) => nominationCard(n, money)),
    newest: newest.map((n) => nominationCard(n, money)),
    // The fixed domain pills; the count is real against the trending ranking.
    tags: FEATURED_DOMAINS.map((domain) => ({ slug: domain, label: domain, count: cards.filter((n) => n.domains.includes(domain)).length })),
  };
}

export const loadPools = cache(() => read("pools", () => poolsCached(), EMPTY_POOLS));

async function questionsCached(): Promise<ExploreQuestionCard[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("questions", async () => (await topQuestions(LIMITS.questions)).map(questionCard), LOG);
}

export const loadQuestions = cache(() => read("questions", () => questionsCached(), [] as ExploreQuestionCard[]));
