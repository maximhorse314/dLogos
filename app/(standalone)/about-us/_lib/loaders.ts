import { cache } from "react";
import { cacheLife } from "next/cache";
import type { RankedNomination } from "@/services/discovery";
import { rankedNominations, siteTotals } from "@/app/_shared/lib/discovery";
import { nominationCounts, pairTopics, voteComments } from "@/app/_shared/lib/showcase";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { Unusable, usable } from "../../_audience/media";
import { LIVE_CANDIDATES, LIVE_POOL, chooseQuote, pickComment, pickLive, pickTopTopic } from "./live";
import type { AboutTotals, LiveNomination, LiveQuote } from "./types";

/**
 * /ABOUT-US' READS, built at deploy (`cacheLife("deploy")`, docs/playbooks/caching.md §4): the
 * page is the same for everyone, so `next build` renders it whole. Each read is `cache()`d around
 * a `"use cache"` body and degrades on its own (`createDeployRead`: a read that fails while
 * building is read again per request, never baked in empty). An empty or unusable answer (`Unusable`) is held for seconds,
 * so the build leaves a per-request hole for it too; the section hides its piece instead of printing a zero.
 *
 * Image budget (the firewall allows 50 `/_next/image` requests per 10 s per visitor): the live
 * nominations' marks are the page's only optimizer images; three cards are on screen, the queued
 * ones are `hidden`, so each turn of the rotation loads one more card's two marks.
 */

const read = createDeployRead("about");

/** "Live" means signed in the last month; without a window, all time. */
const LIVE_WINDOW_DAYS = 30;

async function totalsRead(): Promise<AboutTotals> {
  const totals = await siteTotals();
  if (!totals.votes || !totals.nominations) throw new Unusable("totals: unknown");
  return { nominations: totals.nominations, votes: totals.votes, speakers: totals.speakers, podcasts: totals.podcasts };
}

async function totalsCached(): Promise<AboutTotals | null> {
  "use cache";
  const value = await usable("about-us totals", totalsRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

const keyOf = (row: RankedNomination) => `${row.podcast.id}:${row.nominee.id}`;

/** The all-time ranking first (its counts are totals), then the 30-day one, one row per nomination. */
async function readPool(): Promise<RankedNomination[]> {
  const [allTime, recent] = await Promise.all([
    rankedNominations({ limit: LIVE_POOL }),
    rankedNominations({ limit: LIVE_POOL, windowDays: LIVE_WINDOW_DAYS }),
  ]);
  const seen = new Set<string>();
  return [...allTime, ...recent].filter((row) => {
    if (!row.podcast.slug || seen.has(keyOf(row))) return false;
    seen.add(keyOf(row));
    return true;
  });
}

/** A garnish read: a failure is logged and the cards fall back to the other quotes. */
function logged<T>(label: string, fallback: T) {
  return (error: unknown): T => {
    console.error(`[about] ${label} failed`, error);
    return fallback;
  };
}

/**
 * The rotating cards: the nominations with the most votes that carry a fan's words (a question,
 * else a topic, else a comment left with a vote). The pool is both rankings; rows with no quote
 * drop out, the rest are shortlisted by their ranking count, only the shortlist gets its exact
 * counts read, and `pickLive` makes the final call on real numbers.
 */
async function liveRead(): Promise<LiveNomination[]> {
  const rows = await readPool();
  if (rows.length === 0) throw new Unusable("live: no nominations");
  const podcastIds = rows.map((r) => r.podcast.id);
  const [topics, comments] = await Promise.all([
    pairTopics(podcastIds, rows.map((r) => r.nominee.xHandle)).catch(logged("topic quotes", [])),
    voteComments(podcastIds, rows.map((r) => r.nominee.id)).catch(logged("comment quotes", [])),
  ]);

  const shortlist = rows
    .map((row) => {
      const onPair = row.nominee.xHandle ? topics.filter((t) => t.podcastId === row.podcast.id && t.handle === row.nominee.xHandle) : [];
      const question = pickTopTopic(onPair.filter((t) => t.type === "question"), "question");
      const topic = pickTopTopic(onPair.filter((t) => t.type !== "question"), "topic");
      const comment = pickComment(comments.filter((c) => c.podcastId === row.podcast.id && c.nomineeProfileId === row.nominee.id));
      return { row, quote: chooseQuote(question, topic, comment) };
    })
    .filter((c): c is { row: RankedNomination; quote: LiveQuote } => !!c.quote)
    .sort((a, b) => b.row.votes - a.row.votes)
    .slice(0, LIVE_CANDIDATES);
  if (shortlist.length === 0) throw new Unusable("live: no nomination carries a fan's words");

  // Every count on the card is exact (the ranking counts a window), as the nomination page shows it.
  const counts = await nominationCounts(shortlist.map(({ row }) => ({ podcastId: row.podcast.id, nomineeProfileId: row.nominee.id })));
  const live = pickLive(
    shortlist.map(({ row, quote }) => {
      const count = counts.get(keyOf(row));
      if (!count?.votes) return null;
      const key = row.nominee.slug || row.nominee.xHandle;
      return {
        key: `${row.podcast.id}:${key}`,
        guest: row.nominee.name,
        show: row.podcast.name,
        guestImage: row.nominee.imageUrl,
        showImage: row.podcast.imageUrl,
        href: `/podcasts/${row.podcast.slug}/guests/${key}`,
        votes: count.votes,
        votesThisWeek: count.votes7d,
        quote,
      };
    }),
  );
  if (live.length === 0) throw new Unusable("live: no countable nominations");
  return live;
}

async function liveCached(): Promise<LiveNomination[] | null> {
  "use cache";
  const value = await usable("about-us live", liveRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

export const loadTotals = cache(() => read("totals", async () => (await totalsCached()) ?? null as AboutTotals | null, null as AboutTotals | null));
export const loadLive = cache(() => read("live", async () => (await liveCached()) ?? [] as LiveNomination[], [] as LiveNomination[]));
