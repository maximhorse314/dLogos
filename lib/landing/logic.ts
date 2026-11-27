import type { Episode, FeaturedNomination, Nominee, TopicItem, WallShow } from "./data";
import type { SignatureTarget } from "@/lib/nomination/voteCastEvent";

/** Code-point-safe initials, so names with combined glyphs don't render a replacement char. */
export function initialsOf(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] ?? "")
    .join("");
}

/** 9836 -> "2 h 43 min", 1140 -> "19 min". */
export function formatDuration(durationSec: number): string {
  const hours = Math.floor(durationSec / 3600);
  const minutes = Math.floor((durationSec % 3600) / 60);
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`;
}

/**
 * Faces the wall cannot carry: Vaclav Smil's avatar is a 250x300 legacy
 * upload that blurs at card size (audited 2026-07-31), and Nicki Minaj's
 * 404s upstream. Both stay in the data for small or text contexts.
 */
export const LOW_RES_WALL_EXCLUDE: ReadonlySet<string> = new Set(["vaclavsmil", "nickiminaj"]);

/**
 * Wall roster: dedupe by handle, first occurrence wins (AOC is nominated for
 * two shows; her first stays), low-res faces excluded, capped at `limit`.
 */
export function uniqueWallNominees(
  nominees: Nominee[],
  limit: number,
  exclude: ReadonlySet<string> = LOW_RES_WALL_EXCLUDE
): Nominee[] {
  const seen = new Set<string>();
  const out: Nominee[] = [];
  for (const n of nominees) {
    if (seen.has(n.handle) || exclude.has(n.handle)) continue;
    seen.add(n.handle);
    out.push(n);
    if (out.length === limit) break;
  }
  return out;
}

/**
 * The noun a hero card's vote line uses, varied across the field so a sweep of
 * the cards carries the product's whole vocabulary instead of one word sixteen
 * times. The headline above them stays fixed on "episodes".
 *
 * Keyed on the nominee's HANDLE, not the card's slot: a card keeps its wording
 * as it rotates through positions, and the server and client agree without a
 * mount-time pick — a random or render-order choice would be a hydration
 * mismatch by construction (g116).
 */
export const CARD_NOUNS = ["conversation", "episode", "dialogue"] as const;

export function cardNoun(handle: string): string {
  let hash = 0;
  for (const ch of handle) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return CARD_NOUNS[hash % CARD_NOUNS.length];
}

/**
 * The verb a nomination's activity row renders on its card.
 *
 * MOVED to lib/nomination/activityTypes.ts, because every card surface renders
 * this line now, not just this page's featured poster. Re-exported here so the
 * landing's own callers and their tests keep their import path.
 */
export { activityVerb } from "@/lib/nomination/activityTypes";

/* ── Hero field rotation ──────────────────────────────────────────────
 *
 * The field rotates fast enough that every slot has turned over inside a few
 * seconds, which means several slots are always mid-cross-fade at once. Rather
 * than tracking in-flight swaps in state (a swap-start that schedules its own
 * commit timer, which at this cadence leaks timers and lets a later swap clobber
 * an earlier one's fade-out), the whole field is DERIVED from a single counter.
 *
 * The model: swaps fire in order, swap `n` targets slot `n % slots`, and takes
 * the front of the queue. Because each outgoing card goes to the BACK of the
 * queue, the arriving pool index for swap `n` is simply `(slots + n) % length`.
 * That makes every slot's contents a pure function of the tick, so the render is
 * reproducible, unit-testable, and cannot drift from the timers.
 *
 * It also guarantees the property the field depends on: at any tick the on-stage
 * slots hold the `slots` most recent swaps, which map to `slots` consecutive
 * arrivals, so the same nomination can never occupy two slots at once.
 */

/** 0-based number of the most recent swap that targeted `slot`, or null. */
function lastSwapFor(slot: number, ticks: number, slots: number): number | null {
  if (ticks <= slot) return null;
  return slot + Math.floor((ticks - 1 - slot) / slots) * slots;
}

/** Pool index a slot is showing at `ticks`. */
export function heroSlotIndex(slot: number, ticks: number, poolLength: number, slots = 16): number {
  const n = lastSwapFor(slot, ticks, slots);
  if (n === null || poolLength <= slots) return slot;
  return (slots + n) % poolLength;
}

/** Pool index the slot is fading OUT of — its previous occupant. */
export function heroSlotPrevIndex(
  slot: number,
  ticks: number,
  poolLength: number,
  slots = 16,
): number {
  const n = lastSwapFor(slot, ticks, slots);
  if (n === null || poolLength <= slots) return slot;
  const previous = n - slots;
  return previous < 0 ? slot : (slots + previous) % poolLength;
}

/**
 * Whether the slot is still cross-fading at `ticks`. A fade spans `fadeTicks`
 * ticks, so with a fade longer than the interval more than one slot is in
 * flight at a time — which is the wave the field is meant to read as.
 */
export function heroSlotFading(
  slot: number,
  ticks: number,
  slots = 16,
  fadeTicks = 2,
): boolean {
  const n = lastSwapFor(slot, ticks, slots);
  if (n === null) return false;
  return ticks - 1 - n < fadeTicks;
}

/**
 * The hero's one moving word dissolves grain by grain. A clean left-to-right
 * sweep reads as a curtain wipe; sand needs the grains to leave out of order,
 * so each carries its own delay and its own sideways drift. Values are a fixed
 * table rather than Math.random: an SSR/client disagreement here is the g19
 * hydration trap.
 */
const GRAIN_SCATTER = [
  0, 0.62, 0.18, 0.91, 0.35, 0.07, 0.74, 0.44, 1, 0.26, 0.83, 0.12, 0.55, 0.97, 0.31,
];

/**
 * Window (ms) over which a whole word leaves or arrives. Fixed, NOT per-letter:
 * "fun" and "transformative" have to take the same time or the cycle's rhythm
 * changes with the word, and the component's phase timers would only be right
 * for one length.
 */
export const GRAIN_SPREAD_MS = 260;

export interface Grain {
  char: string;
  /** ms into the phase before this grain moves. Always <= GRAIN_SPREAD_MS. */
  delayMs: number;
  /** -1..1 sideways scatter, so grains don't all blow the same way. */
  drift: number;
}

/**
 * Out sweeps left to right (the leading edge goes with the wind first), in
 * settles right to left, so a word never simply mirrors its own exit.
 */
export function grainsFor(word: string, direction: "out" | "in"): Grain[] {
  const chars = Array.from(word);
  const last = Math.max(1, chars.length - 1);
  return chars.map((char, i) => {
    const pos = direction === "out" ? i : last - i;
    const scatter = GRAIN_SCATTER[i % GRAIN_SCATTER.length];
    const sweep = (pos / last) * GRAIN_SPREAD_MS * 0.62;
    return {
      char,
      delayMs: Math.round(sweep + scatter * GRAIN_SPREAD_MS * 0.38),
      // Offset into the same table, so a grain's drift doesn't track its delay.
      drift: Number((GRAIN_SCATTER[(i + 7) % GRAIN_SCATTER.length] * 2 - 1).toFixed(2)),
    };
  });
}

/** Featured strip: selected by title prefix so a data refresh can't silently swap rows. */
export function featuredEpisodes(episodes: Episode[], prefixes: string[]): Episode[] {
  return prefixes
    .map((prefix) => episodes.find((e) => e.title.startsWith(prefix)))
    .filter((e): e is Episode => e !== undefined);
}

/** A featured card shows only the tabs it can actually fill. */
export type FeaturedTabKey = "comments" | "questions" | "topics";

export interface FeaturedTab {
  key: FeaturedTabKey;
  label: string;
  count: number;
}

/**
 * Tabs in a fixed order, empty ones dropped. A pill leading to "nothing here"
 * is a dead end on the section's most prominent card, and the fixed order means
 * the pills a card does show always read the same way.
 */
/** "Comment" at one, "Comments" at any other count. Labels here always sit
 * beside their number, so "Comments 1" reads as a typo rather than a label. */
export function plural(word: string, count: number): string {
  return count === 1 ? word : `${word}s`;
}

export function featuredTabs(n: FeaturedNomination): FeaturedTab[] {
  const questions = topicsOfKind(n.topics, "question").length;
  const topics = topicsOfKind(n.topics, "topic").length;
  return [
    { key: "comments" as const, label: plural("Comment", n.comments.length), count: n.comments.length },
    { key: "questions" as const, label: plural("Question", questions), count: questions },
    { key: "topics" as const, label: plural("Topic", topics), count: topics },
  ].filter((t) => t.count > 0);
}

export function topicsOfKind(topics: TopicItem[], kind: TopicItem["kind"]): TopicItem[] {
  return topics.filter((t) => t.kind === kind);
}

/**
 * Who filed a row. An AI-drafted topic and one a fan wrote are not the same
 * evidence, and the page's whole claim is that the demand is real — so the
 * distinction is rendered, never flattened.
 */
export function sourceLabel(source: TopicItem["source"]): string {
  return source === "ai" ? "Drafted by dLogos" : "Filed by a fan";
}

/**
 * The vote count a nomination should PREFERABLY clear to appear in the grid.
 * The data runs from 1,185 votes down to 1, and a 1-vote card sitting beside
 * a 106-vote one in a section arguing that demand is real argues against it.
 *
 * It is a preference, not a gate — see gridNominations. As a hard floor it
 * emptied the section it was meant to protect: measured 2026-08-10, testnet
 * had exactly two nominations above it once the featured three were taken
 * out, and prod one, so the "live nominations" grid rendered two cards and
 * one card respectively.
 */
export const GRID_MIN_VOTES = 20;

/**
 * The grid under the featured card: real open nominations, the featured ones
 * removed (they are already on screen), deduped by handle+show since the same
 * person can be nominated for several shows.
 *
 * Preserves the CALLER's order rather than re-sorting by all-time votes: the
 * caller decides what "first" means (hottest-this-week ranking normally, an
 * all-time-votes fallback when the hot set is too thin — see
 * lib/load-delphi-landing.ts's `hotNominees`). Re-sorting here used to
 * silently discard that ranking and always show all-time-strongest-first,
 * which defeated the whole point of feeding it a trending-ranked list.
 *
 * `minVotes` is a PREFERENCE: rows that clear it are taken first, and rows
 * below it only top the grid up to `limit` when there are not enough. The
 * same shape as selectTrendingPool — use the strict rule while the data
 * supports it, and degrade to real-but-smaller rather than to empty. A grid
 * showing two cards under the heading "live nominations" makes the argument
 * for demand worse than a 12-vote card does, and every count on these cards
 * is the nomination's real one either way.
 */
export function gridNominations(
  nominees: Nominee[],
  featuredHandles: readonly string[],
  limit: number,
  minVotes: number = GRID_MIN_VOTES
): Nominee[] {
  const skip = new Set(featuredHandles);
  const seen = new Set<string>();
  const candidates = nominees
    .filter((n) => !skip.has(n.handle))
    .filter((n) => {
      const key = `${n.handle}::${n.showSlug}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const clearsFloor = candidates.filter((n) => n.votes >= minVotes);
  if (clearsFloor.length >= limit) return clearsFloor.slice(0, limit);
  return [...clearsFloor, ...candidates.filter((n) => n.votes < minVotes)].slice(0, limit);
}

/** 1185 -> "1,185". Locale pinned so SSR and client cannot disagree (g19 class). */
export function formatVotes(votes: number): string {
  return votes.toLocaleString("en-US");
}

export interface HostBoard {
  /** Top requests by vote count, longest-standing first on a tie. */
  rows: Nominee[];
  /** Every nomination open on the show, prod-wide, not just the rows shown. */
  openNominations: number;
  /** Signatures across all of them, prod-wide. */
  totalVotes: number;
}

/**
 * The host-side view of one show: its top requests, ranked the way a booker
 * would read them, under the show's REAL prod totals.
 *
 * The totals come off the show record rather than the rows, because the rows
 * are a three-name slice of a much longer board: counting them would have the
 * studio teaser claim "5 open requests" for a show whose own plate in the hero
 * wall says 218. Taking both figures from the same source makes that
 * contradiction impossible rather than merely unlikely.
 */
export function hostBoard(nominees: Nominee[], show: WallShow, limit: number): HostBoard {
  return {
    rows: nominees
      .filter((n) => n.showName === show.name)
      .sort((a, b) => b.votes - a.votes || a.handle.localeCompare(b.handle))
      .slice(0, limit),
    openNominations: show.nominations,
    totalVotes: show.votes,
  };
}



/**
 * A nomination as the engage quick-vote target. Null when the row has no live
 * `showId` (the static fallback rows): there is nothing to vote on, and the
 * caller falls back to a link or offers nothing rather than a dead click.
 * Image URLs stay RAW here; the flow resolves them itself.
 */
export function nomineeVoteTarget(n: Nominee): SignatureTarget | null {
  if (!n.showId) return null;
  const [first, ...rest] = n.name.trim().split(/\s+/);
  return {
    speaker: {
      x_handle: n.handle,
      slug: n.slug ?? undefined,
      first_name: first,
      last_name: rest.join(" ") || undefined,
      image_url: n.imageUrl || undefined,
    },
    podcast: {
      id: n.showId,
      slug: n.showSlug,
      name: n.showName,
      image_url: n.showImageUrl || undefined,
    } as SignatureTarget["podcast"],
  };
}

/**
 * Orders nominations so the hero field reads as MANY rooms, not one: a
 * greedy spread that always takes the highest-vote nomination from the
 * least-represented show so far. Pure curation of real rows — votes still
 * decide within a show, and the strongest card of each show surfaces before
 * any show repeats. Deterministic, so SSR and client agree.
 */
export function diverseByShow(nominees: Nominee[], limit: number): Nominee[] {
  const pool = [...nominees].sort((a, b) => b.votes - a.votes || a.handle.localeCompare(b.handle));
  const used = new Map<string, number>();
  const out: Nominee[] = [];
  while (out.length < limit && pool.length > 0) {
    let best = 0;
    for (let i = 1; i < pool.length; i += 1) {
      const a = used.get(pool[i].showName) ?? 0;
      const b = used.get(pool[best].showName) ?? 0;
      if (a < b) best = i;
    }
    const pick = pool.splice(best, 1)[0];
    used.set(pick.showName, (used.get(pick.showName) ?? 0) + 1);
    out.push(pick);
  }
  return out;
}
