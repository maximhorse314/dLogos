import type { LiveNomination, LiveQuote, QuoteKind } from "./types";

/**
 * The live section's choices, pure so they can be tested: which line a card
 * quotes and which nominations get a card.
 *
 * Every card quotes a fan: the top question filed on the nomination, else the
 * top topic, else a comment someone left with their vote. A nomination with no
 * fan words on it gets no card. The cards rotate, three on screen at a time.
 */

/** Cards on screen at once: one per slot. */
export const LIVE_SHOWN = 3;
/** Cards read for the rotation: each slot turns through LIVE_COUNT / LIVE_SHOWN of them. */
export const LIVE_COUNT = 9;
/** Rows read from each ranking (the last 30 days, all time) before the quote reads. */
export const LIVE_POOL = 30;
/** Rows whose counts are read exactly, after the pool is ranked. */
export const LIVE_CANDIDATES = 16;
/** One show may hold at most this many of the cards, so the rotation is not one show. */
export const LIVE_PER_SHOW = 2;
/** A quote shorter than this says nothing; one longer does not fit the card. */
export const QUOTE_MIN = 8;
export const QUOTE_MAX = 140;
/** A vote comment needs a little more to read as a reason ("Experience", "..." do not). */
export const COMMENT_MIN = 16;
/** Rows the testnet seed script writes (scripts/seed-testnet-activity.sql): never a fan's words. */
const SEED_ID_PREFIX = "ceed0000-";
/**
 * Words people type to check the form works ("QA E2E verification comment", "Hello world").
 * Deliberately broad: dropping a real comment that says "test" only means the card quotes another.
 */
const TEST_TEXT = /\b(e2e|qa|lorem|ipsum|hel+o world|test(s|ed|ing)?)\b/i;

/** A line as the card prints it: whitespace collapsed, first letter capitalised (code-point safe). */
export function displayQuote(raw: unknown): string {
  const text = String(raw ?? "").trim().replace(/\s+/g, " ");
  const [first = "", ...rest] = Array.from(text);
  return first.toUpperCase() + rest.join("");
}

function fits(text: string, min = QUOTE_MIN): boolean {
  const length = Array.from(text).length;
  return length >= min && length <= QUOTE_MAX;
}

/** A comment left with a vote (`services/showcase` `ShowcaseVoteComment`). */
export type CommentRow = { id: string; comment: string; isPublic: boolean; isFeatured: boolean; source: string | null };

/** The best topic row of one kind: most votes, then the order given (newest first). */
export function pickTopTopic(rows: readonly { title: string; votes: number }[], kind: Exclude<QuoteKind, "comment">): LiveQuote | null {
  let best: LiveQuote | null = null;
  for (const row of rows) {
    const text = displayQuote(row.title);
    if (!fits(text)) continue;
    const votes = Number(row.votes) || 0;
    if (!best || votes > best.votes) best = { kind, text, votes };
  }
  return best;
}

/**
 * The comment a card quotes: one a fan left with their vote. A featured one
 * first, then the longest that fits (the one that says most), then the order
 * given (newest first). Admin personas (`source: "admin"`), testnet seed rows
 * and private signatures never stand in for a fan.
 */
export function pickComment(rows: readonly CommentRow[]): LiveQuote | null {
  let best: { quote: LiveQuote; featured: boolean; length: number } | null = null;
  for (const row of rows) {
    if (row.source === "admin" || !row.isPublic) continue;
    if (row.id.startsWith(SEED_ID_PREFIX)) continue;
    const text = displayQuote(row.comment);
    if (!fits(text, COMMENT_MIN) || TEST_TEXT.test(text)) continue;
    const featured = row.isFeatured;
    const length = Array.from(text).length;
    const better =
      !best || (featured && !best.featured) || (featured === best.featured && length > best.length);
    if (better) best = { quote: { kind: "comment", text, votes: 0 }, featured, length };
  }
  return best?.quote ?? null;
}

/** The line a card quotes: a question first, then a topic, then a vote comment. */
export function chooseQuote(question: LiveQuote | null, topic: LiveQuote | null, comment: LiveQuote | null): LiveQuote | null {
  return question ?? topic ?? comment;
}

/**
 * The cards, most votes first: one per guest (a person on two shows appears
 * once), at most LIVE_PER_SHOW per show, and only nominations that carry a
 * fan's words. Every row is real; this only decides which of them carry the claim.
 */
export function pickLive(candidates: readonly (LiveNomination | null)[]): LiveNomination[] {
  const seenGuests = new Set<string>();
  const perShow = new Map<string, number>();
  const out: LiveNomination[] = [];
  const ranked = candidates
    .filter((n): n is LiveNomination => n !== null && !!n.quote)
    .sort((a, b) => b.votes - a.votes || b.votesThisWeek - a.votesThisWeek);
  for (const n of ranked) {
    const guest = n.guest.toLowerCase();
    const show = n.show.toLowerCase();
    if (seenGuests.has(guest) || (perShow.get(show) ?? 0) >= LIVE_PER_SHOW) continue;
    seenGuests.add(guest);
    perShow.set(show, (perShow.get(show) ?? 0) + 1);
    out.push(n);
    if (out.length === LIVE_COUNT) break;
  }
  return out;
}

/**
 * The cards dealt into the slots: slot `i` holds picks i, i + LIVE_SHOWN, ...,
 * so the first screen is the three with the most votes and each turn brings in
 * the next by rank.
 */
export function dealSlots<T>(cards: readonly T[], slots = LIVE_SHOWN): T[][] {
  const out: T[][] = Array.from({ length: Math.min(slots, cards.length) }, () => []);
  cards.forEach((card, i) => out[i % slots]?.push(card));
  return out;
}
