import { NO_REPEAT_WINDOW, PROVEN_JACKPOT_VOTES, choose, formatCount, resolveLandings, unchartedLanding, withoutPassed, type Rng } from "./spinLogic";
import type { SpinCard, SpinLanding, SpinShow, SpinSpeaker } from "./types";

/**
 * A page's own Spin (`SpinMini`): the page's side is locked and the other one spins. A podcast page locks its
 * show and spins guests; a speaker page locks its person and spins shows. See docs/routes/spin.md.
 *
 * What it lands on, in order (the fan's "real first, then new"):
 *   1. real      the page's own nominations, with their real counts
 *   2. researched Spin's researched pairings for the page's side, with their take and source
 *   3. uncharted  the pool's people or shows nearest the page's side, which the machine says it has no take on
 */

/** What GET /api/v2/spin/scope answers for a page. */
export interface SpinScopeData {
  /** The side that never spins: "show" on a podcast page, "speaker" on a speaker page. */
  lock: "speaker" | "show";
  /** The page's own side. Always in `speakers` or `shows`. */
  pinnedKey: string;
  speakers: SpinSpeaker[];
  shows: SpinShow[];
  /** Real nominations (their `existing` set) first, then researched pairings. All of them have the page's side. */
  cards: SpinCard[];
  /** The other side's keys, nearest first, for the Uncharted tier. None of them is a real nomination here. */
  candidates: string[];
  asOf: string;
}

export type ScopeTier = "real" | "researched" | "uncharted";

export interface ScopedPool {
  lock: "speaker" | "show";
  pinnedSpeaker: SpinSpeaker | null;
  pinnedShow: SpinShow | null;
  /** Every landing, tier order. */
  landings: SpinLanding[];
  tier: ReadonlyMap<string, ScopeTier>;
}

/** Real nominations beyond this many (by votes) stay out of the machine. They still keep the Uncharted tier honest. */
export const REAL_LANDINGS = 40;

/** Join the API's answer into landings. Null when the page's own side is missing from it. */
export function buildScopedPool(data: SpinScopeData): ScopedPool | null {
  const pinnedSpeaker = data.lock === "speaker" ? data.speakers.find((s) => s.key === data.pinnedKey) ?? null : null;
  const pinnedShow = data.lock === "show" ? data.shows.find((s) => s.key === data.pinnedKey) ?? null : null;
  if (!pinnedSpeaker && !pinnedShow) return null;

  const carded = resolveLandings(data.speakers, data.shows, data.cards);
  const real = carded.filter((l) => l.card.existing).slice(0, REAL_LANDINGS);
  const researched = carded.filter((l) => !l.card.existing);
  const taken = new Set(carded.map((l) => (data.lock === "show" ? l.speaker.key : l.show.key)));

  const speakerBy = new Map(data.speakers.map((s) => [s.key, s]));
  const showBy = new Map(data.shows.map((s) => [s.key, s]));
  const uncharted: SpinLanding[] = [];
  for (const key of data.candidates) {
    if (taken.has(key)) continue;
    if (pinnedShow) {
      const speaker = speakerBy.get(key);
      if (speaker) uncharted.push(unchartedLanding(speaker, pinnedShow));
    } else if (pinnedSpeaker) {
      const show = showBy.get(key);
      if (show) uncharted.push(unchartedLanding(pinnedSpeaker, show));
    }
  }

  const tier = new Map<string, ScopeTier>();
  real.forEach((l) => tier.set(l.id, "real"));
  researched.forEach((l) => tier.set(l.id, "researched"));
  uncharted.forEach((l) => tier.set(l.id, "uncharted"));
  return { lock: data.lock, pinnedSpeaker, pinnedShow, landings: [...real, ...researched, ...uncharted], tier };
}

/**
 * The next landing: the first tier with anything unseen, never a pairing the fan passed on. A real nomination is
 * drawn weighted by its votes (the square root, so the biggest rooms come up more without drowning the rest). Once
 * everything has been seen it goes round again, without the last few.
 */
export function makeScopedPicker(pool: ScopedPool): (history: string[], rng: Rng, avoid: ReadonlySet<string>) => SpinLanding | null {
  return (history, rng, avoid) => {
    const seen = new Set(history);
    for (const t of ["real", "researched", "uncharted"] as const) {
      const fresh = pool.landings.filter((l) => pool.tier.get(l.id) === t && !seen.has(l.id) && !avoid.has(l.id));
      if (fresh.length === 0) continue;
      return (t === "real" ? choose(fresh, rng, (l) => Math.sqrt((l.card.existing?.votes ?? 0) + 1)) : choose(fresh, rng)) ?? null;
    }
    const recent = new Set(history.slice(-Math.min(NO_REPEAT_WINDOW, Math.max(0, pool.landings.length - 1))));
    const again = withoutPassed(pool.landings, avoid).filter((l) => !recent.has(l.id));
    return choose(again.length > 0 ? again : pool.landings, rng) ?? null;
  };
}

/**
 * The pairs the machine shows at rest, before anyone pulls: the real nominations, biggest first, so the page opens
 * on what fans already asked for. VOTE NOW backs whichever is showing.
 */
export function restLandings(pool: ScopedPool, limit = 8): SpinLanding[] {
  const real = pool.landings.filter((l) => pool.tier.get(l.id) === "real");
  const list = real.length > 0 ? real : pool.landings;
  return [...list].sort((a, b) => (b.card.existing?.votes ?? 0) - (a.card.existing?.votes ?? 0)).slice(0, limit);
}

/* ── The page's own nominations, told from their numbers ─────────────── */

export interface RealCardInput {
  speakerKey: string;
  showKey: string;
  votes: number;
  votes7d: number;
  href: string;
  /** Its place among the page's nominations by votes, 1 first. */
  rank: number;
  lock: "speaker" | "show";
  /** The locked person's first name, for a speaker page's line. */
  firstName?: string;
}

function plural(n: number, one: string, many: string): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}

/**
 * A card for a real nomination that has no researched one: every word comes from its numbers (its rank on the
 * page, its week, the vote the fan would cast). It claims nothing else about the pairing.
 */
export function realCard(input: RealCardInput): SpinCard {
  const { votes, votes7d, rank, lock } = input;
  const first = input.firstName?.trim() || "them";
  const headline =
    lock === "show"
      ? rank === 1
        ? "The most-wanted guest on this show."
        : `#${rank} on this show's leaderboard.`
      : rank === 1
        ? `The show fans most want ${first} on.`
        : `Fans' #${rank} show for ${first}.`;
  const week = votes7d > 0 ? `${plural(votes7d, "vote", "votes")} this week. ` : "";
  return {
    speakerKey: input.speakerKey,
    showKey: input.showKey,
    verdict: votes >= PROVEN_JACKPOT_VOTES ? "jackpot" : "wanted",
    headline,
    line: `${week}You'd be vote #${formatCount(votes + 1)}.`,
    sources: [],
    existing: { votes, href: input.href },
    origin: "real",
  };
}
