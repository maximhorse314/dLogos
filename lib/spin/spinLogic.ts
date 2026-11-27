import type { SpinCard, SpinLanding, SpinLock, SpinShow, SpinSpeaker, Verdict } from "./types";

/* ── Timing ────────────────────────────────────────────────────────────
 * One pull, in milliseconds from the press. The left reel lands first and
 * the right keeps going: that gap is the whole anticipation beat.
 */
export const TIMING = {
  leftLock: 1500,
  rightLock: 2300,
  stamp: 2650,
  reveal: 3350,
  /** How long the celebration owns the screen after a yes. */
  yesHold: 1900, pledgedHold: 1700,
  /** How long a refused pair takes to leave before the next pull starts. */
  noExit: 260,
} as const;

export interface PullTimeline {
  leftLock: number;
  rightLock: number;
  stamp: number;
  reveal: number;
}

/**
 * The beats for one pull. With a side locked only one reel runs, so there is
 * no second landing to wait for: the pull is shorter and the locked side's
 * beat collapses to zero.
 */
export function timelineFor(lock: SpinLock): PullTimeline {
  if (lock === "speaker") return { leftLock: 0, rightLock: 1700, stamp: 2050, reveal: 2750 };
  if (lock === "show") return { leftLock: 1500, rightLock: 1500, stamp: 1900, reveal: 2600 };
  return { leftLock: TIMING.leftLock, rightLock: TIMING.rightLock, stamp: TIMING.stamp, reveal: TIMING.reveal };
}

export type Rng = () => number;

/** Small seeded generator so every rule below can be tested exactly. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── Landings ──────────────────────────────────────────────────────── */

export function landingId(card: Pick<SpinCard, "speakerKey" | "showKey">): string {
  return `${card.speakerKey}--${card.showKey}`;
}

/** Join cards to their two sides. A card whose side is missing is dropped, never rendered as a hole. */
export function resolveLandings(speakers: SpinSpeaker[], shows: SpinShow[], cards: SpinCard[]): SpinLanding[] {
  const speakerBy = new Map(speakers.map((s) => [s.key, s]));
  const showBy = new Map(shows.map((s) => [s.key, s]));
  const out: SpinLanding[] = [];
  for (const card of cards) {
    const speaker = speakerBy.get(card.speakerKey);
    const show = showBy.get(card.showKey);
    if (speaker && show) out.push({ id: landingId(card), card, speaker, show });
  }
  return out;
}

/** A jackpot is due after this many pulls without one, and never sooner than `JACKPOT_MIN_GAP`. */
export const JACKPOT_EVERY = 5;
export const JACKPOT_MIN_GAP = 2;
/** A landing cannot come back within this many pulls (or the pool size, if smaller). */
export const NO_REPEAT_WINDOW = 10;

/**
 * A jackpot with at least this many votes is PROVEN: enough people have already asked for it that
 * the pairing carries its own weight. The pool's real nominations run from 2 votes upward, so
 * without this the jackpot slot mostly lands on pairings with a handful of votes and the machine
 * never shows the fan what the biggest rooms look like.
 */
export const PROVEN_JACKPOT_VOTES = 50;

/**
 * Choose the next landing. Rigged for rhythm, the way every real machine is:
 * nothing repeats inside the window, a jackpot arrives about every fifth
 * pull and never back to back, and the verdict changes from pull to pull
 * whenever the pool allows it.
 *
 * `history` is landing ids, oldest first.
 */
/** Pick one: weighted by `weigh` when given (the fan's taste), uniformly otherwise. */
export function choose(list: SpinLanding[], rng: Rng, weigh?: (landing: SpinLanding) => number): SpinLanding | undefined {
  if (list.length === 0) return undefined;
  if (!weigh) return list[Math.floor(rng() * list.length)];
  const weights = list.map(weigh);
  const total = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (!(total > 0)) return list[Math.floor(rng() * list.length)];
  let r = rng() * total;
  for (let i = 0; i < list.length; i++) {
    r -= Math.max(0, weights[i]);
    if (r <= 0) return list[i];
  }
  return list[list.length - 1];
}

/**
 * Pairings the fan said no to never come back (the arena remembers them on the device). If they have said no
 * to everything on offer, repeating a pass beats a machine that cannot pull.
 */
export function withoutPassed(list: SpinLanding[], avoid?: ReadonlySet<string>): SpinLanding[] {
  if (!avoid || avoid.size === 0) return list;
  const kept = list.filter((l) => !avoid.has(l.id));
  return kept.length > 0 ? kept : list;
}

export function pickNext(
  landings: SpinLanding[],
  history: string[],
  rng: Rng,
  weigh?: (landing: SpinLanding) => number,
  avoid?: ReadonlySet<string>
): SpinLanding | null {
  if (landings.length === 0) return null;
  const byId = new Map(landings.map((l) => [l.id, l]));
  const usable = withoutPassed(landings, avoid);
  const window = Math.min(NO_REPEAT_WINDOW, usable.length - 1);
  const recent = new Set(window > 0 ? history.slice(-window) : []);
  let pool = usable.filter((l) => !recent.has(l.id));
  if (pool.length === 0) pool = usable;

  let sinceJackpot = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    if (byId.get(history[i])?.card.verdict === "jackpot") break;
    sinceJackpot++;
  }

  const jackpots = pool.filter((l) => l.card.verdict === "jackpot");
  const rest = pool.filter((l) => l.card.verdict !== "jackpot");
  // The jackpot slot leads with the proven rooms, and falls back to the smaller ones once the big
  // ones are all inside the no-repeat window — so a long session still sees every real nomination.
  const proven = jackpots.filter((l) => (l.card.existing?.votes ?? 0) >= PROVEN_JACKPOT_VOTES);
  const jackpot = proven.length > 0 ? proven : jackpots;

  let candidates = pool;
  if (sinceJackpot >= JACKPOT_EVERY - 1 && jackpots.length > 0) candidates = jackpot;
  else if (sinceJackpot < JACKPOT_MIN_GAP && rest.length > 0) candidates = rest;
  else if (rest.length > 0 && jackpots.length > 0) {
    // In between, a jackpot is possible but rare.
    candidates = rng() < 0.12 ? jackpot : rest;
  }

  const lastVerdict = byId.get(history[history.length - 1] ?? "")?.card.verdict;
  const varied = candidates.filter((l) => l.card.verdict !== lastVerdict);
  const finalPool = varied.length > 0 ? varied : candidates;
  // The rhythm (no repeats, jackpots spaced out, verdicts varied) decides the shortlist; taste decides within it.
  return choose(finalPool, rng, weigh) ?? null;
}

/** What the machine says about a pairing it has no card for. It makes no claim about the pairing itself. */
export const UNCHARTED_COPY = {
  headline: "You tell us.",
  line: "The machine has no take on this pairing yet, so the first word is yours.",
};

export function unchartedLanding(speaker: SpinSpeaker, show: SpinShow): SpinLanding {
  const card: SpinCard = {
    speakerKey: speaker.key,
    showKey: show.key,
    verdict: "uncharted",
    headline: UNCHARTED_COPY.headline,
    line: UNCHARTED_COPY.line,
    sources: [],
    existing: null,
  };
  return { id: landingId(card), card, speaker, show };
}

/**
 * A pairing by its id: the authored card when there is one, otherwise the Uncharted pairing of the two
 * sides, if the machine knows both (the pool, and anyone the fan picked from dLogos). Null for anyone else.
 */
export function resolveLandingId(id: string, landings: SpinLanding[], speakers: SpinSpeaker[], shows: SpinShow[]): SpinLanding | null {
  const authored = landings.find((l) => l.id === id);
  if (authored) return authored;
  const cut = id.indexOf("--");
  if (cut <= 0) return null;
  const speaker = speakers.find((x) => x.key === id.slice(0, cut));
  const show = shows.find((x) => x.key === id.slice(cut + 2));
  return speaker && show ? unchartedLanding(speaker, show) : null;
}

export interface SpinPool {
  speakers: SpinSpeaker[];
  shows: SpinShow[];
}

/**
 * Choose the next landing with one side pinned to `current`.
 *
 * Authored cards for the pinned side come first, because those are the ones
 * with something to say. Each person and show only has a few, so once they
 * have all been seen the machine pairs the pinned side with anyone else in the
 * pool and says plainly that it has no card (`unchartedLanding`). Nothing
 * repeats while there is anything unseen left.
 */
export function pickLocked(
  landings: SpinLanding[],
  pool: SpinPool,
  current: SpinLanding,
  lock: Exclude<SpinLock, null>,
  history: string[],
  rng: Rng,
  weigh?: (landing: SpinLanding) => number,
  avoid?: ReadonlySet<string>
): SpinLanding {
  const seen = new Set(history);
  const pinned = (l: SpinLanding) => (lock === "speaker" ? l.speaker.key === current.speaker.key : l.show.key === current.show.key);

  const authored = landings.filter((l) => pinned(l) && l.id !== current.id && !seen.has(l.id) && !avoid?.has(l.id));
  if (authored.length > 0) return choose(authored, rng, weigh) as SpinLanding;

  const authoredById = new Map(landings.map((l) => [l.id, l]));
  const others =
    lock === "speaker"
      ? pool.shows.filter((sh) => sh.key !== current.show.key).map((sh) => ({ speaker: current.speaker, show: sh }))
      : pool.speakers.filter((sp) => sp.key !== current.speaker.key).map((sp) => ({ speaker: sp, show: current.show }));
  const candidates = others.map(({ speaker, show }) => {
    const id = landingId({ speakerKey: speaker.key, showKey: show.key });
    return authoredById.get(id) ?? unchartedLanding(speaker, show);
  });
  const pickable = withoutPassed(candidates, avoid);
  const unseen = pickable.filter((l) => !seen.has(l.id));
  const from = unseen.length > 0 ? unseen : pickable.length > 0 ? pickable : [current];
  return choose(from, rng, weigh) as SpinLanding;
}

/* ── The fan's own pool (settings) ──────────────────────────────────── */

/** What the fan asked the machine to draw from. Empty everywhere means everyone. */
export interface SpinFilter {
  /** Lane ids (research/lanes.ts). The field keeps its old name so saved filters still parse. */
  categories: string[];
  speakers: string[];
  shows: string[];
}

export const EMPTY_FILTER: SpinFilter = { categories: [], speakers: [], shows: [] };

export function isFilterActive(filter: SpinFilter): boolean {
  return filter.categories.length + filter.speakers.length + filter.shows.length > 0;
}

/**
 * Turn the fan's picks into the pool the machine draws from, or null when
 * nothing is picked.
 *
 * Each side is narrowed on its own, and a named pick beats a category: pick
 * three people and the left reel is those three, whatever categories are on.
 * With no named picks a side is everyone in the chosen categories. A side that
 * would come out empty (a category with no shows in it) stays open to
 * everyone, so a pull is always possible.
 */
export function poolForFilter(
  filter: SpinFilter,
  pool: SpinPool,
  domains: { speakers: Record<string, readonly string[]>; shows: Record<string, readonly string[]> }
): SpinPool | null {
  if (!isFilterActive(filter)) return null;
  const cats = new Set(filter.categories);
  const narrow = <T extends { key: string }>(all: T[], picked: string[], map: Record<string, readonly string[]>): T[] => {
    const named = new Set(picked);
    let out = all;
    if (named.size > 0) out = all.filter((x) => named.has(x.key));
    else if (cats.size > 0) out = all.filter((x) => (map[x.key] ?? []).some((d) => cats.has(d)));
    return out.length > 0 ? out : all;
  };
  return {
    speakers: narrow(pool.speakers, filter.speakers, domains.speakers),
    shows: narrow(pool.shows, filter.shows, domains.shows),
  };
}

/**
 * Choose the next landing inside the fan's pool. Authored cards inside it
 * come first and keep the machine's rhythm. When they run out, the machine
 * pairs people and shows from the pool itself and says plainly that it has no
 * card for the pairing, the same way a lock does.
 */
export function pickFiltered(
  landings: SpinLanding[],
  pool: SpinPool,
  history: string[],
  rng: Rng,
  weigh?: (landing: SpinLanding) => number,
  avoid?: ReadonlySet<string>
): SpinLanding | null {
  if (pool.speakers.length === 0 || pool.shows.length === 0) return null;
  const sp = new Set(pool.speakers.map((x) => x.key));
  const sh = new Set(pool.shows.map((x) => x.key));
  const recent = new Set(history.slice(-NO_REPEAT_WINDOW));

  const inside = landings.filter((l) => sp.has(l.speaker.key) && sh.has(l.show.key));
  const fresh = inside.filter((l) => !recent.has(l.id) && !avoid?.has(l.id));
  if (fresh.length > 0) return pickNext(fresh, history, rng, weigh);

  const authoredById = new Map(inside.map((l) => [l.id, l]));
  const pairs: SpinLanding[] = [];
  for (const speaker of pool.speakers) {
    for (const show of pool.shows) {
      const id = landingId({ speakerKey: speaker.key, showKey: show.key });
      pairs.push(authoredById.get(id) ?? unchartedLanding(speaker, show));
    }
  }
  const pickable = withoutPassed(pairs, avoid);
  const unseen = pickable.filter((l) => !recent.has(l.id));
  const from = unseen.length > 0 ? unseen : pickable;
  return choose(from, rng, weigh) ?? null;
}

/**
 * The pairs the home screen shows while nobody has pulled yet, in the order
 * it shows them. Every one is a pairing a fan could vote for as it stands
 * (VOTE NOW backs whatever is on screen), so they are the authored cards,
 * inside the fan's own pool when there is one. A pool with no authored card
 * in it shows its own combinations instead, which vote as Uncharted.
 *
 * The order is fixed for a given seed, because the server renders the first
 * pair too and the two must agree.
 */
export function attractLandings(landings: SpinLanding[], pool: SpinPool | null, rng: Rng, limit = 40): SpinLanding[] {
  let list = landings;
  if (pool) {
    const sp = new Set(pool.speakers.map((x) => x.key));
    const sh = new Set(pool.shows.map((x) => x.key));
    list = landings.filter((l) => sp.has(l.speaker.key) && sh.has(l.show.key));
    if (list.length === 0) {
      list = [];
      for (const speaker of pool.speakers) for (const show of pool.shows) list.push(unchartedLanding(speaker, show));
    }
  }
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.slice(0, limit);
}

/* ── Reels ─────────────────────────────────────────────────────────── */

/**
 * The left reel's beat: a run of hard cuts that ease out into a few slow
 * ticks, summing to exactly `totalMs` so the lock lands on the clock.
 */
export function flickerSchedule(totalMs: number, fastMs = 58): number[] {
  const tail = [84, 112, 150, 200, 262];
  const tailSum = tail.reduce((a, b) => a + b, 0);
  const fastBudget = Math.max(0, totalMs - tailSum);
  const fastCount = Math.max(1, Math.floor(fastBudget / fastMs));
  const fast = Array.from({ length: fastCount }, () => fastMs);
  // Put whatever is left over into the first cut so the sum is exact.
  fast[0] += fastBudget - fastCount * fastMs;
  return [...fast, ...tail];
}

/** A run of keys ending on `targetKey`, never showing the same key twice in a row. */
export function reelSequence(keys: string[], targetKey: string, length: number, rng: Rng): string[] {
  const others = keys.filter((k) => k !== targetKey);
  if (others.length === 0) return Array.from({ length }, () => targetKey);
  const out: string[] = [];
  for (let i = 0; i < length - 1; i++) {
    let next = others[Math.floor(rng() * others.length)];
    const isLastFiller = i === length - 2;
    // No doubles, and the frame before the landing is never the landing itself.
    let guard = 0;
    while ((next === out[i - 1] || (isLastFiller && next === targetKey)) && guard++ < 8) {
      next = others[Math.floor(rng() * others.length)];
    }
    out.push(next);
  }
  out.push(targetKey);
  return out;
}

/* ── Copy ──────────────────────────────────────────────────────────── */

export const VERDICT_WORD: Record<Verdict, string> = {
  hilarious: "Hilarious.",
  absurd: "Absurd.",
  timely: "Timely.",
  great_pick: "Great pick.",
  jackpot: "Jackpot.",
  wanted: "Wanted.",
  uncharted: "Uncharted.",
};

/** "LFG!" is the one exclamation mark in the machine (Ankit, 2026-09-18). The house register bans them everywhere else. */
export const YES_LABELS = ["F*ck yes", "LFG!", "Let's go", "I'd binge that", "Make it happen", "Book it"];
export const NO_LABELS = ["Hell no", "Screw that", "Skip", "Hard pass", "Nope"];
/** What SPIN turns into once the fan has something to say. */
export const SUBMIT_LABELS = ["LFG!", "Send it", "Say it loud", "Put it on record", "Ship it", "Make some noise"];
/** The word that owns the screen after a submit. */
export const CHEERS = ["LFG!", "Let's go.", "Hell yes.", "That's the one.", "Now we're talking."];
/** The home screen does not sit still either: the title and the line under it take turns. The first of each is what the server renders. */
export const HOME_TITLES = ["Who should talk to who?", "Dream episode. Go.", "Book the unbookable.", "Make them talk.", "Start something."];
export const HOME_SUBS = ["One pull. One pairing. Your call.", "Spin for chaos. Vote for keeps.", "Hosts book what fans back.", "Somebody has to go first."];
/** What the top of the screen says while the reels run. */
export const SPIN_HYPE = ["Shuffling the greats", "Could be anyone", "Hold on", "Here it comes"];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The button labels for a landing. Derived from its id so a re-render never reshuffles them. */
export function ctaLabels(id: string): { yes: string; no: string; submit: string; cheer: string } {
  const h = hash(id);
  return {
    yes: YES_LABELS[h % YES_LABELS.length],
    no: NO_LABELS[(h >>> 8) % NO_LABELS.length],
    submit: SUBMIT_LABELS[(h >>> 16) % SUBMIT_LABELS.length],
    cheer: CHEERS[(h >>> 4) % CHEERS.length],
  };
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

/**
 * The fact under the cheer. `alreadyIn` is how many fans the say-why screen
 * just showed in the room, so the two screens can never disagree: a room of
 * 24 makes you vote #25, and an empty one is yours.
 */
export function yesLine(alreadyIn: number): string {
  return alreadyIn > 0 ? `You are vote #${formatCount(alreadyIn + 1)}.` : "You started this one.";
}
