import type { SpinLane } from "./research/lanes";
import type { Rng } from "./spinLogic";
import type { SpinLanding } from "./types";

/**
 * The machine learns what a fan likes while they play, and leans on it.
 *
 * Every pairing carries tags: its lane, the lanes of its person and show, and
 * their registry categories. What the fan does feeds a taste profile over those
 * tags. Each spin then weighs the candidates by how well they fit that profile,
 * through a softmax whose temperature falls as the fan plays: the first spins
 * are fully random, and the machine narrows as it learns. A slice of spins
 * always stays random, so it never collapses into one lane and stops being fun.
 */
export interface Taste {
  lanes: Partial<Record<SpinLane, number>>;
  cats: Record<string, number>;
  /** How many things the fan has done. Drives how sure the machine is. */
  signals: number;
}

export const EMPTY_TASTE: Taste = { lanes: {}, cats: {}, signals: 0 };

export type TasteSignal = "yes" | "why" | "share" | "no" | "lock";

/** A yes is the strongest vote of taste; a written why or a share confirms it; a pass counts against. */
export const SIGNAL_WEIGHT: Record<TasteSignal, number> = { yes: 3, why: 1, share: 1, no: -1, lock: 1 };
/** Older taste fades a little with every new signal, so the machine follows the fan as they change their mind. */
export const DECAY = 0.94;
/** Share of spins that ignore taste entirely. */
export const EXPLORE = 0.15;
/**
 * How hard a sure machine leans. Affinity is first divided by the fan's strongest lane, so a card squarely in
 * that lane scores about 1 and one merely near it (a politician on a comedian's show) well under 1, however long
 * the fan has played; the falling temperature is then the only thing that sharpens the pick. Without that
 * division scores grew without bound, and a fixed clamp made the near cards tie with the real ones.
 */
const SHARPNESS = 3;
/** Scores are clamped so one lane can never make every other pairing impossible. */
const MAX_LOGIT = 8;

interface Tags {
  lanes: Map<SpinLane, number>;
  cats: Set<string>;
}

function laneTags(side: "speaker" | "show" | null, landing: SpinLanding): Tags {
  const lanes = new Map<SpinLane, number>();
  const bump = (lane: SpinLane | undefined, w: number) => {
    if (lane) lanes.set(lane, Math.max(lanes.get(lane) ?? 0, w));
  };
  if (side !== "show") (landing.speaker.lanes ?? []).forEach((l) => bump(l, 0.5));
  if (side !== "speaker") (landing.show.lanes ?? []).forEach((l) => bump(l, 0.5));
  if (!side) bump(landing.card.lane, 1);
  const cats = new Set<string>([
    ...(side !== "show" ? landing.speaker.categories ?? [] : []),
    ...(side !== "speaker" ? landing.show.categories ?? [] : []),
  ]);
  return { lanes, cats };
}

/** Fold one thing the fan did into their taste. A lock only teaches about the side that was held. */
export function learn(taste: Taste, landing: SpinLanding, signal: TasteSignal, side: "speaker" | "show" | null = null): Taste {
  const w = SIGNAL_WEIGHT[signal];
  const tags = laneTags(signal === "lock" ? side : null, landing);
  const lanes: Partial<Record<SpinLane, number>> = {};
  for (const [lane, v] of Object.entries(taste.lanes) as Array<[SpinLane, number]>) lanes[lane] = v * DECAY;
  tags.lanes.forEach((tw, lane) => (lanes[lane] = (lanes[lane] ?? 0) + w * tw));
  const cats: Record<string, number> = {};
  for (const [c, v] of Object.entries(taste.cats)) cats[c] = v * DECAY;
  tags.cats.forEach((c) => (cats[c] = (cats[c] ?? 0) + w * 0.5));
  return { lanes, cats, signals: taste.signals + 1 };
}

/** How well a pairing fits the fan's taste. Zero for a fan who has done nothing. */
export function affinity(taste: Taste, landing: SpinLanding): number {
  const tags = laneTags(null, landing);
  let score = 0;
  tags.lanes.forEach((tw, lane) => (score += tw * (taste.lanes[lane] ?? 0)));
  if (tags.cats.size > 0) {
    let c = 0;
    tags.cats.forEach((cat) => (c += taste.cats[cat] ?? 0));
    score += (0.5 * c) / Math.sqrt(tags.cats.size);
  }
  return score;
}

/** High at first (nearly uniform), lower the more the fan has done (sharper). */
export function temperature(signals: number): number {
  return Math.max(0.6, 2.5 / (1 + 0.3 * signals));
}

/**
 * The weight function for one spin, or undefined for a plain random pick:
 * before the fan has done anything, and on the explore slice of spins.
 */
export function tasteWeigher(taste: Taste, rng: Rng): ((landing: SpinLanding) => number) | undefined {
  if (taste.signals === 0) return undefined;
  if (rng() < EXPLORE) return undefined;
  const t = temperature(taste.signals);
  const scale = Math.max(1, ...Object.values(taste.lanes).map((v) => Math.abs(v ?? 0)));
  return (landing) => Math.exp(Math.max(-MAX_LOGIT, Math.min(MAX_LOGIT, (SHARPNESS * affinity(taste, landing)) / scale / t)));
}

/**
 * Pairings close to one the fan just backed: the same person first, then the
 * same show, then the same lane and shared categories, nudged by their taste.
 * Never the pairing itself, nor anything in `exclude` (what they already voted for).
 */
export function moreLikeThis(target: SpinLanding, landings: SpinLanding[], taste: Taste, n = 3, exclude: ReadonlySet<string> = new Set()): SpinLanding[] {
  const targetTags = laneTags(null, target);
  const scored = landings
    .filter((l) => l.id !== target.id && !exclude.has(l.id))
    .map((l) => {
      let s = 0;
      // Outranks everything else combined (show 3 + lane 2 + a shared category or two), so the same person always leads.
      if (l.speaker.key === target.speaker.key) s += 8;
      if (l.show.key === target.show.key) s += 3;
      if (l.card.lane && l.card.lane === target.card.lane) s += 2;
      const tags = laneTags(null, l);
      tags.cats.forEach((c) => targetTags.cats.has(c) && (s += 1));
      s += 0.2 * affinity(taste, l);
      return { l, s };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.l.id.localeCompare(b.l.id));
  // One per person, so three suggestions are three different people where the pool allows.
  const out: SpinLanding[] = [];
  const people = new Set<string>();
  for (const { l } of scored) {
    if (people.has(l.speaker.key)) continue;
    people.add(l.speaker.key);
    out.push(l);
    if (out.length === n) break;
  }
  return out;
}
