/**
 * Explore (delphi restyle) — pure logic. No React, no DOM, no data imports.
 *
 * Ported from explore-v2's exploreLogic (BLD-2326, mutation-tested there) and
 * adapted to real data: the derived `votesToday` and the invented show-size
 * tiers are gone, so "trending" sorts on the real 7-day count and there is no
 * size facet. Every function is a pure function of its arguments.
 */

import type {
  ExploreNomination,
  ExploreTag,
  FilterState,
  SortKey,
} from "./types";

/** Fixed en-US so the server and the client agree. An unpinned toLocaleString
 *  renders differently per locale and produces a hydration mismatch. */
export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

/** "Vote" at one, "Votes" otherwise — same helper the landing page uses. */
export function plural(word: string, count: number): string {
  return count === 1 ? word : `${word}s`;
}

/**
 * Initials from a display name, safe for names outside the BMP.
 * `charAt(0)` indexes a UTF-16 code *unit*, so an astral first character
 * yields half a surrogate pair. `Array.from` iterates code points.
 */
export function initialsOf(name: string): string {
  const words = name
    .replace(/^The\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  const letters = words.map((word) => Array.from(word)[0] ?? "").join("");
  return letters.toUpperCase() || "?";
}

/**
 * Filter order is search -> tags. An empty `tags` array means "no constraint",
 * not "match nothing" — getting that backwards silently empties the page.
 * `tags` here are the toolbar's domain pills (FEATURED_DOMAINS), so a
 * nomination matches when its show carries that domain — see `n.domains`.
 */
export function filterNominations(
  nominations: readonly ExploreNomination[],
  opts: { query: string; tags: readonly string[] },
): ExploreNomination[] {
  const query = opts.query.trim().toLowerCase();

  return nominations.filter((n) => {
    if (query) {
      const haystack = `${n.guest} ${n.podcast}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    if (opts.tags.length && !n.domains.some((d) => opts.tags.includes(d))) {
      return false;
    }
    return true;
  });
}

/**
 * Sort is total and deterministic — every comparator falls through to `id` so
 * two nominations with equal counts can never swap order between renders.
 * "trending" is the real 7-day count (all-time votes break ties, so a page of
 * quiet-this-week rows still orders sensibly instead of arbitrarily).
 * "new" has no client-side comparator: its pool (`data.newest`) already
 * arrives ordered by real creation date (first_vote_at desc) from the server,
 * and `Array.prototype.sort` is spec-stable, so a no-op comparator preserves
 * that order through filtering rather than re-ranking by vote count.
 */
export function sortNominations(
  nominations: readonly ExploreNomination[],
  sort: SortKey,
): ExploreNomination[] {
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

/** A search wins the title outright — the query is what the visitor asked for. */
export function gridTitle(sort: SortKey, query: string): string {
  const trimmed = query.trim();
  return trimmed ? `"${trimmed}"` : GRID_TITLES[sort];
}

/** "N nominations" normally, "N results" once anything narrows the set. */
export function gridCount(total: number, narrowed: boolean): string {
  if (narrowed) return `${formatCount(total)} ${plural("result", total)}`;
  return `${formatCount(total)} ${plural("nomination", total)}`;
}

/** Narrowing only — sort is a plain toggle, so a non-default sort neither
 *  flips the count wording to "results" nor summons the Clear affordance. */
export function isNarrowed(state: FilterState): boolean {
  return state.tags.length > 0 || state.query.trim().length > 0;
}

/** Toggle a value in a multi-select facet, preserving the caller's order. */
export function toggleFacet<T>(current: readonly T[], value: T): T[] {
  return current.includes(value)
    ? current.filter((v) => v !== value)
    : [...current, value];
}

/**
 * Shelf rows for one domain, ordered by the active sort. A shelf under
 * `min` rows returns [] so the caller hides it — two lonely cards under a
 * section head read as a broken query, not a collection.
 */
export function shelfFor(
  nominations: readonly ExploreNomination[],
  domain: string,
  sort: SortKey,
  min = 3,
): ExploreNomination[] {
  const rows = sortNominations(
    nominations.filter((n) => n.domains.includes(domain)),
    sort,
  );
  return rows.length >= min ? rows : [];
}

/**
 * Which domain tags become shelves: the `max` with the most real matches
 * (label alphabetical tiebreak), not a fixed prefix of the tag list. `tags`
 * carries a real count per domain already, so ranking by it means a domain
 * that actually has data always wins a shelf slot over an emptier one that
 * merely sorts earlier in the toolbar's fixed pill order.
 */
export function topTagsByCount(tags: readonly ExploreTag[], max: number): ExploreTag[] {
  return [...tags]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, max);
}

/**
 * The "Rising this month" rail, minus faces already shown in the visible grid.
 * Repeating the leaders directly under themselves reads as padding; the rail
 * exists to surface what the grid's top rows don't. Under `min` fresh rows the
 * rail hides entirely.
 */
export function dedupeRising(
  rising: readonly ExploreNomination[],
  shownIds: readonly string[],
  min = 3,
): ExploreNomination[] {
  const shown = new Set(shownIds);
  const fresh = rising.filter((n) => !shown.has(n.id));
  return fresh.length >= min ? fresh : [];
}
