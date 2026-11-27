/**
 * Browse-page logic for the App Router pages — the pure functions of
 * `components/explore-delphi/exploreLogic.ts` and
 * `components/browse-delphi/browseLogic.ts`, copied (app-router-migration.md
 * §2c: those directories are only rendered by the Pages tree). No React, no
 * DOM, no data imports; every sort is total and deterministic (id tiebreak).
 */

import type { BrowsePillOption, BrowsePodcast, BrowseSpeaker, PodcastSortKey, SpeakerSortKey } from "@/lib/browse/types";
import type { ExploreNomination, ExploreTag, SortKey } from "@/lib/explore/types";
import { GRID_SECTION } from "@/lib/browse/sections";
import { readEnumParam, readParam, type UrlState } from "./urlState";

/** Fixed en-US so the server and the client agree. */
export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

export function plural(word: string, count: number): string {
  return count === 1 ? word : `${word}s`;
}

const INITIAL = new RegExp("[\\p{L}\\p{N}]", "u");

/**
 * Initials from a person's or a show's name: the first letter or digit of the first two words
 * that have one ("The" dropped), so symbols and emoji never become an initial; "?" when there is
 * none. Safe for names outside the BMP.
 */
export function initialsOf(name: string): string {
  const letters = name
    .replace(/^The\s+/i, "")
    .split(/\s+/)
    .map((word) => word.match(INITIAL)?.[0] ?? "")
    .filter(Boolean)
    .slice(0, 2);
  return letters.join("").toUpperCase() || "?";
}

export function formatFollowers(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

/* ── The grid's URL state ─────────────────────────────────────────────── */

export interface GridState<S extends string> {
  sort: S;
  domains: string[];
  /** `?grid_all=1` — every row, not just the first page. */
  all: boolean;
}

export function readGridState<S extends string>(
  url: UrlState,
  sorts: readonly S[],
): GridState<S> {
  const domain = readParam(url, GRID_SECTION, "domain");
  return {
    sort: readEnumParam(url, GRID_SECTION, "sort", sorts, sorts[0]),
    domains: domain ? domain.split(",").filter(Boolean) : [],
    all: readParam(url, GRID_SECTION, "all") === "1",
  };
}

/** Toggle a value in a multi-select facet, preserving the caller's order. */
export function toggleFacet<T>(current: readonly T[], value: T): T[] {
  return current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
}

/** Which domain tags become shelves: the `max` with the most real matches. */
export function topTagsByCount(tags: readonly ExploreTag[], max: number): ExploreTag[] {
  return [...tags].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, max);
}

/* ── Podcasts ─────────────────────────────────────────────────────────── */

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

export function sortPodcasts(pods: readonly BrowsePodcast[], sort: PodcastSortKey): BrowsePodcast[] {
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

const PODCAST_GRID_TITLES: Record<PodcastSortKey, string> = {
  trending: "Trending now",
  most: "Most voted",
  nominated: "Most nominated",
};

export function podcastGridTitle(sort: PodcastSortKey, query = ""): string {
  const trimmed = query.trim();
  return trimmed ? `"${trimmed}"` : PODCAST_GRID_TITLES[sort];
}

/** Rows for one featured domain, trending order; under `min` rows → [] (hidden). */
export function podcastShelfFor(pods: readonly BrowsePodcast[], domain: string, min = 3): BrowsePodcast[] {
  const rows = pods
    .filter((p) => p.domains.includes(domain))
    .sort((a, b) => b.votes30d - a.votes30d || b.votes - a.votes || a.id.localeCompare(b.id));
  return rows.length >= min ? rows : [];
}

/* ── Speakers ─────────────────────────────────────────────────────────── */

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

export function sortSpeakers(speakers: readonly BrowseSpeaker[], sort: SpeakerSortKey): BrowseSpeaker[] {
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

const SPEAKER_GRID_TITLES: Record<SpeakerSortKey, string> = {
  trending: "Trending now",
  most: "Most requested",
  audience: "Biggest audiences",
};

export function speakerGridTitle(sort: SpeakerSortKey, query = ""): string {
  const trimmed = query.trim();
  return trimmed ? `"${trimmed}"` : SPEAKER_GRID_TITLES[sort];
}

export function gridResultCount(total: number, noun: string): string {
  return `${formatCount(total)} ${plural(noun, total)}`;
}

/** Domain pills by frequency across the loaded set (alphabetical tiebreak). */
export function deriveDomainPills(rows: readonly { domains: string[] }[], max = 8): BrowsePillOption[] {
  const counts = new Map<string, number>();
  for (const row of rows) for (const domain of row.domains) counts.set(domain, (counts.get(domain) ?? 0) + 1);
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([domain, count]) => ({ key: domain, label: domain, count }));
}

/** One shelf per domain with at least `min` rows, densest first, rows by all-time votes. */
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
    .map(([domain, list]) => ({ domain, rows: [...list].sort((a, b) => b.votes - a.votes || a.id.localeCompare(b.id)) }));
}

/* ── Nominations (explore) ────────────────────────────────────────────── */

export function filterNominations(
  nominations: readonly ExploreNomination[],
  opts: { query: string; tags: readonly string[] },
): ExploreNomination[] {
  const query = opts.query.trim().toLowerCase();
  return nominations.filter((n) => {
    if (query && !`${n.guest} ${n.podcast}`.toLowerCase().includes(query)) return false;
    if (opts.tags.length && !n.domains.some((d) => opts.tags.includes(d))) return false;
    return true;
  });
}

/** "new" keeps the pool's server order (first_vote_at desc); sort is stable. */
export function sortNominations(nominations: readonly ExploreNomination[], sort: SortKey): ExploreNomination[] {
  const byId = (a: ExploreNomination, b: ExploreNomination) => a.id.localeCompare(b.id);
  return [...nominations].sort((a, b) => {
    switch (sort) {
      case "most":
        return b.votes - a.votes || byId(a, b);
      case "new":
        return 0;
      case "trending":
      default:
        return b.votes7d - a.votes7d || b.votes - a.votes || byId(a, b);
    }
  });
}

const GRID_TITLES: Record<SortKey, string> = {
  trending: "Trending now",
  most: "Most voted",
  new: "New nominations",
};

export function gridTitle(sort: SortKey, query = ""): string {
  const trimmed = query.trim();
  return trimmed ? `"${trimmed}"` : GRID_TITLES[sort];
}

export function gridCount(total: number, narrowed: boolean): string {
  if (narrowed) return `${formatCount(total)} ${plural("result", total)}`;
  return `${formatCount(total)} ${plural("nomination", total)}`;
}

export function shelfFor(nominations: readonly ExploreNomination[], domain: string, sort: SortKey, min = 3): ExploreNomination[] {
  const rows = sortNominations(
    nominations.filter((n) => n.domains.includes(domain)),
    sort,
  );
  return rows.length >= min ? rows : [];
}

/** Rows for one domain in the pool's own order (a server ranking, /nominations); under `min` rows → []. */
export function domainShelfInOrder(nominations: readonly ExploreNomination[], domain: string, min = 3): ExploreNomination[] {
  const rows = nominations.filter((n) => n.domains.includes(domain));
  return rows.length >= min ? rows : [];
}

/** "Rising this month" minus faces already in the visible grid; under `min` fresh rows → []. */
export function dedupeRising(rising: readonly ExploreNomination[], shownIds: readonly string[], min = 3): ExploreNomination[] {
  const shown = new Set(shownIds);
  const fresh = rising.filter((n) => !shown.has(n.id));
  return fresh.length >= min ? fresh : [];
}
