import { cache } from "react";
import { cacheLife } from "next/cache";
import { categoryDomainOf, normalizeCategorySlugs, resolveNominationCategories } from "@/constants/categories";
import type { RankedNomination } from "@/services/discovery";
import { rankedNominations, siteTotals } from "@/app/_shared/lib/discovery";
import { nominationCounts, nominationVoters, profileCategories } from "@/app/_shared/lib/showcase";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { Unusable, artworkLoads, faceUrl, photoLoads, usable } from "../../_audience/media";
import { letterInitials, shortName } from "../../_audience/format";
import { SPONSOR_TOPICS } from "./brief";
import { estimatePool } from "./estimate";
import type { EstimatorNomination, FanFace, FeaturedNomination, SponsorsTotals } from "./types";

/**
 * /SPONSORS' READS, built at deploy (`cacheLife("deploy")`, docs/playbooks/caching.md §4): the
 * page is the same for everyone, so `next build` renders it whole. Each read is `cache()`d around
 * a `"use cache"` body and degrades on its own (`createDeployRead`: a read that fails while
 * building is read again per request, never baked in empty).
 *
 * - **Nominations** (the estimator and the brief's suggestions): the most-voted nominations of all
 *   time with their 7-day votes and their categories, derived the one way the nomination page
 *   derives them (`resolveNominationCategories` over the show's and the guest's categories), then
 *   grouped into registry domains.
 * - **Featured** (the placement mockups): the first of those whose guest photo and show artwork
 *   both load, with recent public voters who have photos. Photos are HEAD-checked once per build.
 * - **Totals**: the platform's nominations and votes.
 */

const read = createDeployRead("sponsors");

const NOMINATION_COUNT = 48;
const WEEK_SCAN = 200;
const FEATURED_SCAN = 12;
const FAN_COUNT = 5;

const keyOf = (row: RankedNomination) => `${row.podcast.id}:${row.nominee.slug || row.nominee.xHandle}`;
const hrefOf = (row: RankedNomination) => `/podcasts/${row.podcast.slug}/guests/${row.nominee.slug || row.nominee.xHandle}`;

async function nominationsRead(): Promise<EstimatorNomination[]> {
  const [allTime, week] = await Promise.all([
    rankedNominations({ limit: NOMINATION_COUNT }),
    // Wider than the pool so a missing row genuinely means no votes this week.
    rankedNominations({ limit: WEEK_SCAN, windowDays: 7 }).catch(() => [] as RankedNomination[]),
  ]);
  const rows = allTime.filter((r) => r.podcast.slug && (r.nominee.slug || r.nominee.xHandle));
  if (rows.length === 0) throw new Unusable("nominations: empty");
  // Stored categories mix slugs with labels written where slugs belong; normalize rescues the labels.
  const guestCats = await profileCategories(rows.map((r) => r.nominee.id));
  const votes7d = new Map(week.map((w) => [keyOf(w), w.votes]));
  // Photos that no longer load are dropped here, so the marks draw initials without a broken optimizer request.
  const [faces, arts] = await Promise.all([
    Promise.all(rows.map((row) => photoLoads(row.nominee.imageUrl))),
    Promise.all(rows.map((row) => artworkLoads(row.podcast.imageUrl))),
  ]);
  return rows.map((row, i) => {
    const categories = resolveNominationCategories(normalizeCategorySlugs(row.podcast.categories), normalizeCategorySlugs(guestCats.get(row.nominee.id) ?? []));
    return {
      id: keyOf(row),
      guest: row.nominee.name,
      guestInitials: letterInitials(row.nominee.name),
      guestImage: faces[i] ? faceUrl(row.nominee.imageUrl) : null,
      show: row.podcast.name,
      showInitials: letterInitials(row.podcast.name),
      showImage: arts[i] ? row.podcast.imageUrl : null,
      votes: row.votes,
      votes7d: votes7d.get(keyOf(row)) ?? 0,
      domains: Array.from(new Set(categories.map(categoryDomainOf).filter((d): d is string => d !== null))),
      href: hrefOf(row),
    };
  });
}

async function nominationsCached(): Promise<EstimatorNomination[] | null> {
  "use cache";
  const value = await usable("sponsors nominations", nominationsRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

/** One real nomination for the placement mockups: the first, by votes, whose photo and artwork both load. */
async function featuredRead(): Promise<FeaturedNomination> {
  const rows = (await rankedNominations({ limit: FEATURED_SCAN * 2 })).filter((r) => r.podcast.slug && (r.nominee.slug || r.nominee.xHandle));
  if (rows.length === 0) throw new Unusable("featured: no nominations");
  const scan = rows.slice(0, FEATURED_SCAN);
  const checks = await Promise.all(
    scan.map(async (row) => (await Promise.all([photoLoads(row.nominee.imageUrl), artworkLoads(row.podcast.imageUrl)])).every(Boolean)),
  );
  const at = checks.indexOf(true);
  const row = at >= 0 ? scan[at] : rows[0];
  const bothLoad = at >= 0;
  const key = { podcastId: row.podcast.id, nomineeProfileId: row.nominee.id };

  const [fans, counts] = await Promise.all([
    readFans(key).catch((error: unknown) => {
      console.error("[sponsors] featured fans failed", error);
      return [] as FanFace[];
    }),
    nominationCounts([key]).catch(() => null),
  ]);
  return {
    guest: row.nominee.name,
    guestInitials: letterInitials(row.nominee.name),
    guestImage: bothLoad ? faceUrl(row.nominee.imageUrl) : null,
    show: row.podcast.name,
    showInitials: letterInitials(row.podcast.name),
    showImage: bothLoad ? row.podcast.imageUrl : null,
    votes: row.votes,
    votes7d: counts?.get(`${key.podcastId}:${key.nomineeProfileId}`)?.votes7d ?? 0,
    href: hrefOf(row),
    fans,
  };
}

async function featuredCached(): Promise<FeaturedNomination | null> {
  "use cache";
  const value = await usable("sponsors featured", featuredRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

/** Recent public voters on one nomination with photos that load, newest first, as "Ana R.". */
async function readFans(key: { podcastId: string; nomineeProfileId: string }): Promise<FanFace[]> {
  const candidates = ((await nominationVoters([key], FAN_COUNT * 3)).get(`${key.podcastId}:${key.nomineeProfileId}`) ?? []).filter((f) => f.imageUrl);
  const live = await Promise.all(candidates.map((f) => photoLoads(f.imageUrl)));
  return candidates
    .filter((_, i) => live[i])
    .slice(0, FAN_COUNT)
    .flatMap((f) => {
      const image = faceUrl(f.imageUrl);
      const name = shortName(f.name);
      return image && name ? [{ name, initials: letterInitials(name), image }] : [];
    });
}

async function totalsRead(): Promise<SponsorsTotals> {
  const totals = await siteTotals();
  if (!totals.nominations || !totals.votes) throw new Unusable("totals: unknown");
  return { nominations: totals.nominations, votes: totals.votes };
}

async function totalsCached(): Promise<SponsorsTotals | null> {
  "use cache";
  const value = await usable("sponsors totals", totalsRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

/** The topics with at least one nomination the estimator can rank, in the brief's order. */
export function topicsOf(nominations: EstimatorNomination[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const n of estimatePool(nominations)) for (const d of n.domains) counts.set(d, (counts.get(d) ?? 0) + 1);
  return SPONSOR_TOPICS.filter((name) => counts.has(name)).map((name) => ({ name, count: counts.get(name) ?? 0 }));
}

export const loadNominations = cache(() => read("nominations", async () => (await nominationsCached()) ?? [] as EstimatorNomination[], [] as EstimatorNomination[]));
export const loadFeatured = cache(() => read("featured", async () => (await featuredCached()) ?? null as FeaturedNomination | null, null as FeaturedNomination | null));
export const loadTotals = cache(() => read("totals", async () => (await totalsCached()) ?? null as SponsorsTotals | null, null as SponsorsTotals | null));
