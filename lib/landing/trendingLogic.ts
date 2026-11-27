import { SHOW_TOP_SPEAKERS, SPEAKER_TOP_SHOWS, type Nominee, type RelatedItem, type WallShow } from "./data";

/**
 * Trending rails: the same NOMINEES / WALL_SHOWS rows the rest of the page
 * renders, re-cut as two ranked lists. Deriving from the shared records rather
 * than a hand-picked list keeps this section incapable of disagreeing with the
 * hero wall or the host-studio teaser about the same show (the j422 rule: one
 * fact, one source).
 */

export interface TrendingSpeaker {
  /** The person's profiles.id: the key of a row's live counts. Absent on static fallback rows. */
  profileId?: string;
  handle: string;
  name: string;
  imageUrl: string;
  href: string;
  /** Votes summed across every show the person is nominated for. */
  totalVotes: number;
  /** The strongest single nomination, for the fallback descriptor. */
  topShowName: string;
}

/**
 * Speakers ranked by total signatures. A person nominated for several shows
 * (AOC is, twice) counts once with their votes SUMMED, because "trending"
 * describes the person, not one pairing; identity fields come from their
 * highest-voted nomination so the link lands on the strongest page.
 */
export function trendingSpeakers(nominees: Nominee[], limit: number): TrendingSpeaker[] {
  const byHandle = new Map<string, { top: Nominee; totalVotes: number }>();
  for (const n of nominees) {
    const cur = byHandle.get(n.handle);
    if (!cur) {
      byHandle.set(n.handle, { top: n, totalVotes: n.votes });
    } else {
      cur.totalVotes += n.votes;
      if (n.votes > cur.top.votes) cur.top = n;
    }
  }
  return Array.from(byHandle.values())
    .sort((a, b) => b.totalVotes - a.totalVotes || a.top.handle.localeCompare(b.top.handle))
    .slice(0, limit)
    .map(({ top, totalVotes }) => ({
      handle: top.handle,
      name: top.name,
      imageUrl: top.imageUrl,
      href: top.href,
      totalVotes,
      topShowName: top.showName,
    }));
}

/** Shows ranked by signatures across their whole board, strongest first. */
export function trendingShows(shows: WallShow[], limit: number): WallShow[] {
  return [...shows].sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name)).slice(0, limit);
}

/**
 * The marks each rail carries on its right: a speaker shows the rooms they are
 * wanted in, a show shows who its audience is asking for. Both read from the
 * SAME prod records the hero wall's hover panel uses, so a row here and a card
 * up there can never name different shows for the same person.
 *
 * Capped in one place rather than at each call site: the stack overlaps its
 * marks, and past three they stop being legible as individual faces.
 */
export const STACK_LIMIT = 3;

export function showsAskedOn(
  handle: string,
  limit = STACK_LIMIT,
  source: Record<string, RelatedItem[]> = SPEAKER_TOP_SHOWS,
): RelatedItem[] {
  return (source[handle] ?? []).slice(0, limit);
}

export function speakersAskedFor(
  slug: string,
  limit = STACK_LIMIT,
  source: Record<string, RelatedItem[]> = SHOW_TOP_SPEAKERS,
): RelatedItem[] {
  return (source[slug] ?? []).slice(0, limit);
}

/**
 * EDITORIAL two-word descriptors, "Bitcoin · Markets" style — what each person
 * is known for, so the speaker rail can carry no numbers (the votes already
 * appear on the wall, the grid and the featured cards; a third statement of
 * the same figure reads as padding). These are copy, NOT prod data, which is
 * why they live here and not in data.ts, whose header promises every field is
 * a live prod value (the j424 precedent for the one illustrative figure).
 *
 * Stored as one " · " string rather than an array because that is the form the
 * register test polices; categoriesFor splits it for the pills.
 */
export const SPEAKER_DESCRIPTORS: Record<string, string> = {
  richardheartwin: "Crypto · Wealth",
  lily4liberty: "Free speech · China",
  saylor: "Bitcoin · Markets",
  elonmusk: "Space · AI",
  itsdeaann: "Politics · Debate",
  anandmahindra: "Industry · India",
  datarepublican: "Data · Politics",
  leemonbaird: "Distributed systems · Crypto",
  vaclavsmil: "Energy · Growth",
  danwwang: "Technology · China",
};

/**
 * The descriptor as one pill per category. An unknown handle yields NO pills
 * rather than a "Wanted on X" fallback: the shows a person is asked on now
 * render as their own marks on the right of the row, so the fallback would
 * state the same fact twice, and "Wanted on The Joe Rogan Experience" is a
 * sentence wearing a pill, not a category.
 */
export function categoriesFor(handle: string): string[] {
  const label = SPEAKER_DESCRIPTORS[handle];
  return label ? label.split(" · ") : [];
}
