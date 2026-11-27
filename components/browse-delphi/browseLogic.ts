/**
 * Browse pages — pure logic. No React, no DOM, no data imports. Same
 * discipline as explore-delphi/exploreLogic.ts: every sort is total and
 * deterministic (id tiebreak), an empty facet array means "no constraint",
 * and anything derived is derived from the rows actually loaded.
 */

import type {
  BrowsePillOption,
  BrowsePodcast,
  BrowseSpeaker,
  PodcastSortKey,
  SpeakerSortKey,
} from "./types";

export { formatCount, plural, initialsOf, toggleFacet, topTagsByCount } from "@/components/explore-delphi/exploreLogic";
import { formatCount, plural } from "@/components/explore-delphi/exploreLogic";

export function filterPodcasts(
  pods: readonly BrowsePodcast[],
  opts: { query: string; domains: readonly string[] },
): BrowsePodcast[] {
  const query = opts.query.trim().toLowerCase();
  return pods.filter((p) => {
    if (query && !p.name.toLowerCase().includes(query)) return false;
    if (opts.domains.length && !p.domains.some((d) => opts.domains.includes(d))) return false;
    return true;
  });
}

export function sortPodcasts(
  pods: readonly BrowsePodcast[],
  sort: PodcastSortKey,
): BrowsePodcast[] {
  const byId = (a: BrowsePodcast, b: BrowsePodcast) => a.id.localeCompare(b.id);
  return [...pods].sort((a, b) => {
    switch (sort) {
      case "most":
        return b.votes - a.votes || byId(a, b);
      case "nominated":
        return b.nominations - a.nominations || b.votes - a.votes || byId(a, b);
      case "trending":
      default:
        return b.votes30d - a.votes30d || b.votes - a.votes || byId(a, b);
    }
  });
}

export function filterSpeakers(
  speakers: readonly BrowseSpeaker[],
  opts: { query: string; domains: readonly string[] },
): BrowseSpeaker[] {
  const query = opts.query.trim().toLowerCase();
  return speakers.filter((sp) => {
    if (query && !`${sp.name} ${sp.xHandle}`.toLowerCase().includes(query)) return false;
    if (opts.domains.length && !sp.domains.some((d) => opts.domains.includes(d))) return false;
    return true;
  });
}

export function sortSpeakers(
  speakers: readonly BrowseSpeaker[],
  sort: SpeakerSortKey,
): BrowseSpeaker[] {
  const byId = (a: BrowseSpeaker, b: BrowseSpeaker) => a.id.localeCompare(b.id);
  return [...speakers].sort((a, b) => {
    switch (sort) {
      case "most":
        return b.votes - a.votes || byId(a, b);
      case "audience":
        return b.followers - a.followers || b.votes - a.votes || byId(a, b);
      case "trending":
      default:
        return b.votes7d - a.votes7d || b.votes - a.votes || byId(a, b);
    }
  });
}

const PODCAST_GRID_TITLES: Record<PodcastSortKey, string> = {
  trending: "Trending now",
  most: "Most voted",
  nominated: "Most nominated",
};

const SPEAKER_GRID_TITLES: Record<SpeakerSortKey, string> = {
  trending: "Trending now",
  most: "Most requested",
  audience: "Biggest audiences",
};

export function podcastGridTitle(sort: PodcastSortKey, query: string): string {
  const trimmed = query.trim();
  return trimmed ? `"${trimmed}"` : PODCAST_GRID_TITLES[sort];
}

export function speakerGridTitle(sort: SpeakerSortKey, query: string): string {
  const trimmed = query.trim();
  return trimmed ? `"${trimmed}"` : SPEAKER_GRID_TITLES[sort];
}

export function gridResultCount(total: number, noun: string): string {
  return `${formatCount(total)} ${plural(noun, total)}`;
}

/**
 * Domain pills, by frequency across the loaded set (alphabetical tiebreak).
 * Domains rather than the 75 fine slugs: at browse scale a handful of dense
 * buckets beats twenty sparse ones, and the registry already groups them.
 * Rows with no domain simply don't contribute — a set with no category data
 * (speakers today) yields [] and the caller hides the row.
 */
export function deriveDomainPills(
  rows: readonly { domains: string[] }[],
  max = 8,
): BrowsePillOption[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const domain of row.domains) {
      counts.set(domain, (counts.get(domain) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([domain, count]) => ({ key: domain, label: domain, count }));
}

/**
 * One shelf per domain with at least `min` rows, densest first, rows by
 * all-time votes. Same "no lonely shelves" rule as explore's shelfFor — two
 * cards under a section head read as a broken query.
 */
export function domainShelves<T extends { domains: string[]; votes: number; id: string }>(
  rows: readonly T[],
  min = 4,
): Array<{ domain: string; rows: T[] }> {
  const byDomain = new Map<string, T[]>();
  for (const row of rows) {
    for (const domain of row.domains) {
      const list = byDomain.get(domain) ?? [];
      list.push(row);
      byDomain.set(domain, list);
    }
  }
  return Array.from(byDomain.entries())
    .filter(([, list]) => list.length >= min)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([domain, list]) => ({
      domain,
      rows: [...list].sort((a, b) => b.votes - a.votes || a.id.localeCompare(b.id)),
    }));
}

/**
 * Rows for one featured domain (FEATURED_DOMAINS), trending order (30-day
 * votes, all-time votes as tiebreak) — the /explore shelfFor precedent
 * ported to podcasts' own trending signal. A shelf under `min` rows returns
 * [] so the caller hides it. Which domains get called with this (picked by
 * real count via topTagsByCount) is the caller's job, not this function's.
 */
export function podcastShelfFor(
  pods: readonly BrowsePodcast[],
  domain: string,
  min = 3,
): BrowsePodcast[] {
  const rows = pods
    .filter((p) => p.domains.includes(domain))
    .sort((a, b) => b.votes30d - a.votes30d || b.votes - a.votes || a.id.localeCompare(b.id));
  return rows.length >= min ? rows : [];
}

/** Speakers new enough to lead a "New to dLogos" rail — needs a real date. */
export function formatFollowers(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}
