import { categoryDomainOf } from "@/constants/categories";
import type { Poll } from "@/services/polls";

/**
 * Pure browse logic for the polls index. Kept out of the component so the
 * filter/sort rules are unit-testable without rendering.
 */

/** "answered" is a filter wearing the sort row: it narrows to polls you have answered. */
export type PollSortKey = "most" | "new" | "answered";

export interface PollShowPill {
  /** The show's name, or "editorial" for polls with no show behind them. */
  key: string;
  label: string;
  count: number;
}

export const EDITORIAL_KEY = "editorial";

/** Which show a poll belongs to, for the pill row. */
export function showKeyOf(poll: Poll): string {
  const subject = poll.subject;
  if (!subject) return EDITORIAL_KEY;
  if (subject.type === "podcast") return subject.name;
  if (subject.type === "nomination" && subject.podcastName) return subject.podcastName;
  return EDITORIAL_KEY;
}

/** One pill per show carrying polls, biggest first. */
export function pollShowPills(polls: Poll[]): PollShowPill[] {
  const byKey = new Map<string, PollShowPill>();
  for (const p of polls) {
    const key = showKeyOf(p);
    const existing = byKey.get(key);
    if (existing) existing.count += 1;
    else byKey.set(key, { key, label: key === EDITORIAL_KEY ? "dLogos Team" : key, count: 1 });
  }
  return Array.from(byKey.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * Which domains a poll sits in.
 *
 * DOMAIN level, not leaf slug: the registry has 79 slugs and a board carries a
 * couple of dozen polls, so leaf pills would be a row of ones. This is the same
 * call /podcasts and /speakers made at browse scale.
 */
export function pollDomains(poll: Poll): string[] {
  const domains = poll.categories
    .map((slug) => categoryDomainOf(slug))
    .filter((d): d is string => Boolean(d));
  return Array.from(new Set(domains));
}

export interface PollDomainPill {
  key: string;
  label: string;
  count: number;
}

/**
 * Pills DERIVED from what the board actually holds, rather than a fixed list:
 * a pill that matches nothing is a dead control, and poll subjects cluster in
 * whatever the shows behind them are about.
 */
export function pollDomainPills(polls: Poll[]): PollDomainPill[] {
  const byKey = new Map<string, PollDomainPill>();
  for (const p of polls) {
    for (const domain of pollDomains(p)) {
      const existing = byKey.get(domain);
      if (existing) existing.count += 1;
      else byKey.set(domain, { key: domain, label: domain, count: 1 });
    }
  }
  return Array.from(byKey.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * Which PERSON a poll is about, for the people facet.
 *
 * A speaker subject is the person; a nomination is a person in a room, so it
 * carries one too. A podcast poll is about a show and belongs to no person —
 * it is excluded rather than bucketed under something invented.
 */
export function personKeyOf(poll: Poll): string | null {
  const subject = poll.subject;
  if (!subject) return null;
  if (subject.type === "speaker" || subject.type === "nomination") return subject.name;
  return null;
}

export interface PollPersonPill {
  key: string;
  label: string;
  count: number;
}

export function pollPersonPills(polls: Poll[]): PollPersonPill[] {
  const byKey = new Map<string, PollPersonPill>();
  for (const p of polls) {
    const key = personKeyOf(p);
    if (!key) continue;
    const existing = byKey.get(key);
    if (existing) existing.count += 1;
    else byKey.set(key, { key, label: key, count: 1 });
  }
  return Array.from(byKey.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function matchesQuery(poll: Poll, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  // The stake is not rendered on a card, so it is not searched either: a hit on
  // text nobody can see reads as a broken filter.
  return [
    poll.question,
    poll.outcome ?? "",
    poll.subject?.name ?? "",
    poll.subject?.podcastName ?? "",
    ...poll.options.map((o) => o.label),
  ]
    .join(" ")
    .toLowerCase()
    .includes(q);
}

export interface PollFilters {
  query: string;
  /** Domain names. Empty means every domain. */
  domains: readonly string[];
  /** Show keys. Empty means every show. */
  shows: readonly string[];
  /** Person names. Empty means everyone. */
  people?: readonly string[];
  /** Poll ids this viewer has answered, when narrowing to those. */
  answeredIds?: ReadonlySet<string>;
}

/**
 * Facets are ANDed and values within a facet are ORed, which is what a reader
 * expects: two domains widens, a domain plus a show narrows.
 */
export function filterPolls(polls: Poll[], filters: PollFilters): Poll[] {
  return polls
    .filter((p) =>
      filters.domains.length === 0
        ? true
        : pollDomains(p).some((d) => filters.domains.includes(d)),
    )
    .filter((p) => (filters.shows.length === 0 ? true : filters.shows.includes(showKeyOf(p))))
    .filter((p) => {
      const people = filters.people ?? [];
      if (people.length === 0) return true;
      const key = personKeyOf(p);
      // A poll about a show has no person, so a people filter excludes it
      // rather than quietly keeping it.
      return key !== null && people.includes(key);
    })
    .filter((p) => (filters.answeredIds ? filters.answeredIds.has(p.id) : true))
    .filter((p) => matchesQuery(p, filters.query));
}

export function sortPolls(polls: Poll[], sort: PollSortKey): Poll[] {
  const out = [...polls];
  // "answered" is a filter, not an order; the ones you answered read best newest
  // first, the same as "new".
  if (sort === "new" || sort === "answered") {
    out.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.votesCount - a.votesCount);
  } else {
    out.sort((a, b) => b.votesCount - a.votesCount || b.createdAt.localeCompare(a.createdAt));
  }
  return out;
}
