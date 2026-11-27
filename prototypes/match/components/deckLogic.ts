import type { DeepenStep, MatchDecision, MatchItem, MatchTally } from "./types";

/** Cards held in memory. The visible run is `size`; "keep swiping" extends into the rest. */
export const DECK_CAPACITY = 16;

/** Live rooms per fresh pairing. Two known rooms, then something nobody has opened. */
const LIVE_RUN = 2;

/**
 * Interleave live rooms with fresh pairings so the deck never turns into a
 * wall of one kind. Runs of `LIVE_RUN` live cards are punctuated by a single
 * fresh one; whichever list runs dry first, the other simply continues.
 */
export function buildDeck(live: MatchItem[], fresh: MatchItem[]): MatchItem[] {
  const out: MatchItem[] = [];
  let l = 0;
  let f = 0;
  while (out.length < DECK_CAPACITY && (l < live.length || f < fresh.length)) {
    for (let k = 0; k < LIVE_RUN && l < live.length && out.length < DECK_CAPACITY; k++) {
      out.push(live[l++]);
    }
    if (f < fresh.length && out.length < DECK_CAPACITY) out.push(fresh[f++]);
    // Neither list advanced — nothing left to place, so stop rather than spin.
    if (l >= live.length && f >= fresh.length) break;
  }
  return out;
}

export function tallyDecisions(decisions: MatchDecision[]): MatchTally {
  return decisions.reduce<MatchTally>(
    (acc, d) => {
      if (d.action === "vote" || d.action === "allIn") acc.voted += 1;
      if (d.action === "save") acc.saved += 1;
      if (d.action === "skip") acc.passed += 1;
      acc.pledgedUsd += d.pledgedUsd;
      return acc;
    },
    { voted: 0, saved: 0, passed: 0, pledgedUsd: 0 }
  );
}

export const DEEPEN_STEPS: DeepenStep[] = ["comment", "pledge", "rally"];

/** Returns null on the last step — the caller reads that as "flow is done". */
export function nextDeepenStep(step: DeepenStep): DeepenStep | null {
  const i = DEEPEN_STEPS.indexOf(step);
  return i < 0 || i >= DEEPEN_STEPS.length - 1 ? null : DEEPEN_STEPS[i + 1];
}

/** 1183 → "1.2k". Kept local so the prototype has no cross-feature import. */
export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return `${n}`;
}

export function formatUsd(n: number): string {
  if (n >= 1_000) return `$${(n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1)}k`;
  return `$${n}`;
}

/**
 * Normalise a momentum series into an SVG polyline. A flat series would divide
 * by zero, so it renders along the midline instead.
 */
export function sparklinePoints(series: number[], width: number, height: number): string {
  if (series.length < 2) return "";
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min;
  const stepX = width / (series.length - 1);
  return series
    .map((v, i) => {
      const y = span === 0 ? height / 2 : height - ((v - min) / span) * height;
      return `${(i * stepX).toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}
