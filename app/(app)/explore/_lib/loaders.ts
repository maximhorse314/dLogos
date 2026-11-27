import { cache } from "react";
import { cacheLife } from "next/cache";
import { FEATURED_DOMAINS } from "@/constants/categories";
import { EXPLORE_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import type { BrowseSpeaker } from "@/lib/browse/types";
import type { ExploreNomination, ExplorePodcastCard, ExploreQuestionCard, ExploreTag } from "@/lib/explore/types";
import { rankedPodcasts, rankedSpeakers, topQuestions } from "@/app/_shared/lib/discovery";
import { nominationCard, podcastCard, podcastRailCard, questionCard, rankingsWithMoney, speakerCard, votesByCardId } from "@/app/_shared/lib/browseCards";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";

/**
 * /EXPLORE'S READS, built at deploy (`cacheLife("deploy")`, docs/playbooks/caching.md §4): the
 * page is the same for everyone, so `next build` renders it whole. Each read is `cache()`d (the
 * sections share one promise) around a `"use cache"` body; the cards' counts are live holes
 * (`app/_shared/sections/browse/live.tsx`), not part of these.
 *
 * - `loadPools`: the four nomination lists (all-time grid pool, the 7-day counts joined onto it,
 *   rising this month, newest) with their money, one statement (`rankingsWithMoney`). The grid, the
 *   tag shelves, the rising rail and the closer read it.
 * - `loadPodcasts`, `loadSpeakers`, `loadQuestions`: the rails, each its own read.
 */

const read = createDeployRead("explore");
const LOG = { page: "explore" };

export interface ExplorePools {
  nominations: ExploreNomination[];
  rising: ExploreNomination[];
  newest: ExploreNomination[];
  tags: ExploreTag[];
}

const EMPTY_POOLS: ExplorePools = { nominations: [], rising: [], newest: [], tags: [] };

async function poolsCached(): Promise<ExplorePools | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("pools", readPools, LOG);
}

/** The pools' rankings; the money covers the three that become cards (the week's only counts). */
export const POOL_RANKINGS = {
  allTime: { limit: LIMITS.gridPool },
  // Wider than the grid, so a missing row genuinely means no votes this week.
  week: { limit: LIMITS.week, windowDays: 7 },
  rising: { limit: LIMITS.rising, windowDays: 30 },
  newest: { limit: LIMITS.newest, sort: "newest" },
} as const;
export const POOL_MONEY = ["allTime", "rising", "newest"] as const;

async function readPools(): Promise<ExplorePools> {
  const {
    ranked: { allTime, week, rising, newest },
    money,
  } = await rankingsWithMoney(POOL_RANKINGS, POOL_MONEY);
  const week7 = votesByCardId(week);
  const card = (n: (typeof allTime)[number]) => nominationCard(n, money, week7.get(`${n.podcast.id}:${n.nominee.slug || n.nominee.xHandle}`) ?? 0);
  const nominations = allTime.map(card);
  return {
    nominations,
    rising: rising.map(card),
    newest: newest.map(card),
    // The fixed domain pills; the count is real against the grid pool.
    tags: FEATURED_DOMAINS.map((domain) => ({ slug: domain, label: domain, count: nominations.filter((n) => n.domains.includes(domain)).length })),
  };
}

export const loadPools = cache(() => read("pools", () => poolsCached(), EMPTY_POOLS));

async function podcastsCached(): Promise<ExplorePodcastCard[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("podcasts", async () => (await rankedPodcasts({ sort: "window", windowDays: 30, limit: LIMITS.podcasts })).map((p) => podcastRailCard(podcastCard(p))), LOG);
}

/** "Up-and-coming podcasts": the shows with the most votes this month. */
export const loadPodcasts = cache(() => read("podcasts", () => podcastsCached(), [] as ExplorePodcastCard[]));

async function speakersCached(): Promise<BrowseSpeaker[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("speakers", async () => (await rankedSpeakers({ sort: "month", limit: LIMITS.speakers })).map(speakerCard), LOG);
}

/** "Emerging voices": the people with the most votes this month. */
export const loadSpeakers = cache(() => read("speakers", () => speakersCached(), [] as BrowseSpeaker[]));

async function questionsCached(): Promise<ExploreQuestionCard[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("questions", async () => (await topQuestions(LIMITS.questions)).map(questionCard), LOG);
}

export const loadQuestions = cache(() => read("questions", () => questionsCached(), [] as ExploreQuestionCard[]));
