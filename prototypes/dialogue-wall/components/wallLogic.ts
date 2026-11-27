/**
 * Pure wall logic — no React, no DOM, so the rules the wall depends on can be
 * tested without rendering a drifting column.
 */

import type { WallCard, WallTopic } from "./data";
import { FILTERABLE_TOPICS, LIVE_MIN_VOTES, LIVE_NAME_TOPICS } from "./data";

/** Cards per column before the wall stops adding columns. */
export const MIN_CARDS_PER_COLUMN = 3;

/**
 * The category a card shows.
 *
 * MOCK, DELIBERATELY, and the one invented thing on the surface: only the
 * nominations in LIVE_NAME_TOPICS carry a real editorial category, and every
 * other row gets one by hashing its id. Ankit asked for mock categories now
 * with the backend later, so this is the seam that gets deleted when
 * nominations carry real taxonomy: return the row's own category and the rest
 * of the page is unchanged.
 *
 * Hashed rather than random so a card keeps the same category between renders,
 * between the two copies of a drifting column, and between server and client.
 */
export function categoryOf(card: WallCard): string {
  if (card.topic) return card.topic;
  let hash = 0;
  for (let i = 0; i < card.id.length; i++) hash = (hash * 31 + card.id.charCodeAt(i)) >>> 0;
  return FILTERABLE_TOPICS[hash % FILTERABLE_TOPICS.length] as string;
}

/** Search matches the guest, the show, and the category. */
export function matchesQuery(card: WallCard, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [card.guest, card.podcast, categoryOf(card)].join(" ").toLowerCase().includes(q);
}

/**
 * Filters on the category the card actually SHOWS, not on the raw topic field.
 * The two differ for any row without an editorial topic, and if the pill read
 * the field while the chip read the fallback, a card labelled Sport would
 * disappear under the Sport pill.
 */
export function filterCards(cards: WallCard[], topic: WallTopic, query: string): WallCard[] {
  return cards.filter(
    (card) => (topic === "All" || categoryOf(card) === topic) && matchesQuery(card, query)
  );
}

/**
 * Round-robin into columns, so a column is not one long run of the same shows.
 * Columns are capped by how many cards there are: a column with one card in it
 * loops visibly every few seconds, which reads as a glitch rather than a drift.
 */
export function toColumns(cards: WallCard[], columnCount: number): WallCard[][] {
  const usable = Math.max(1, Math.min(columnCount, Math.ceil(cards.length / MIN_CARDS_PER_COLUMN)));
  const columns: WallCard[][] = Array.from({ length: usable }, () => []);
  cards.forEach((card, i) => {
    (columns[i % usable] as WallCard[]).push(card);
  });
  return columns.filter((col) => col.length > 0);
}

/** Alternating drift, so neighbouring columns never scroll as one slab. */
export function columnDirection(index: number): "up" | "down" {
  return index % 2 === 0 ? "up" : "down";
}

/**
 * Duration derived from the card count, not fixed: a fixed duration means a
 * column of 3 cards and a column of 9 travel the same distance in the same
 * time, so the long one visibly races.
 */
export const SECONDS_PER_CARD = 11;

export function columnDuration(cardCount: number, secondsPerCard = SECONDS_PER_CARD): number {
  return Math.max(secondsPerCard * 2, cardCount * secondsPerCard);
}

/** The shape the prod hottest-nominations endpoint returns, narrowed to what the wall uses. */
export interface LiveNominationRow {
  votes_count?: number;
  x_handle?: string | null;
  top_podcast_id?: string | null;
  nominee?: {
    slug?: string | null;
    x_handle?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    image_url?: string | null;
  } | null;
  podcast?: {
    id?: string | null;
    name?: string | null;
    slug?: string | null;
    image_url?: string | null;
  } | null;
}

/** Canonical form the vote and share chokepoints expect: lowercase, no `@`. */
export function normalizeHandle(handle: string | null | undefined): string {
  return (handle ?? "").trim().replace(/^@/, "").toLowerCase();
}

/**
 * Prod rows -> wall cards. Drops anything the wall cannot state truthfully OR
 * cannot act on: no podcast means no pairing to show, no podcast UUID or no
 * handle means the vote chokepoint has nothing to write against, and a row
 * below the floor reads as an empty campaign. Deduped by person (several people
 * are nominated for more than one show; the highest-voted pairing wins) and
 * sorted by real standing.
 */
export function mapLiveNominations(rows: LiveNominationRow[]): WallCard[] {
  const seen = new Set<string>();
  const out: WallCard[] = [];

  for (const row of [...rows].sort((a, b) => (b.votes_count ?? 0) - (a.votes_count ?? 0))) {
    const votes = row.votes_count ?? 0;
    const nominee = row.nominee;
    const podcast = row.podcast;
    if (!nominee || !podcast?.name || !podcast.slug) continue;
    if (votes < LIVE_MIN_VOTES) continue;

    const podcastId = podcast.id ?? row.top_podcast_id ?? "";
    const xHandle = normalizeHandle(nominee.x_handle ?? row.x_handle);
    // A card with no podcast id or no handle cannot cast a vote, and a vote
    // button that cannot vote is worse than no card.
    if (!podcastId || !xHandle) continue;

    const guest = [nominee.first_name, nominee.last_name]
      .filter((part) => part && part !== "null")
      .join(" ")
      .trim();
    if (!guest || !nominee.slug) continue;
    if (seen.has(nominee.slug)) continue;
    seen.add(nominee.slug);

    out.push({
      id: `${podcastId}:${xHandle}`,
      podcastId,
      guest,
      guestImage: nominee.image_url ?? null,
      xHandle,
      podcast: podcast.name,
      podcastSlug: podcast.slug,
      podcastImage: podcast.image_url ?? null,
      votes,
      href: `/podcasts/${podcast.slug}/guests/${nominee.slug}`,
      topic: LIVE_NAME_TOPICS[guest],
    });
  }

  return out;
}

/**
 * Deterministic shuffle (mulberry32 + Fisher-Yates). Seeded rather than raw
 * Math.random so the same seed always produces the same wall — which is what
 * makes it testable, and what keeps a re-render from reshuffling under the
 * reader's cursor between the click and the paint.
 */
export function shuffleWithSeed<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/** 1185 -> "1,185". Locale pinned so SSR and client agree. */
export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

export function plural(word: string, count: number): string {
  return count === 1 ? word : `${word}s`;
}

/** Code-point-safe initials, so combined glyphs never render a replacement char. */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] ?? "")
    .join("")
    .toUpperCase();
}

/** Result count for the toolbar, shown only while the wall is narrowed. */
export function resultLabel(count: number): string {
  return `${count} ${plural("nomination", count)}`;
}
