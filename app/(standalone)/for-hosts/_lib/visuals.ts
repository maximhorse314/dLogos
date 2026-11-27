import type { WallShow } from "./types";
import { WALL_SIZE, WALL_YOU_INDEX } from "./content";

/**
 * The page's figures as pure data, computed on the server so the markup
 * carries them and no client timer re-renders a grid.
 */

/** A deterministic 0..1 for an index and a salt (the design's Knuth hash). */
function unit(i: number, salt: number): number {
  return ((Math.imul(i + 1, 2654435761) ^ Math.imul(salt + 7, 40503)) >>> 0) / 4294967296;
}

export type WallTile =
  | { kind: "you" }
  | {
      kind: "show";
      show: WallShow;
      /** The tile's own colour while its artwork loads (or if it never does). */
      hue: number;
      /** CSS custom-property values. Strings, never numbers: a number in a
       *  React `style` custom property is dropped on hydration (g82). */
      duration: string;
      delay: string;
      rest: string;
      /** Lit for good when reduced motion stops the cycle, so the wall still reads as a crowd. */
      hot: boolean;
    }
  | { kind: "blank"; hue: number; duration: string; delay: string; rest: string; hot: boolean };

/**
 * The noise wall: 120 tiles, one of them yours. Each other tile flares on its
 * own CSS cycle (a 6-11s loop with the flare in its last eighth), so about
 * one tile in twelve is lit at any moment, the same density as the design's
 * timer. Shows fill the tiles in order; when the directory read came back
 * short, the remainder are the design's abstract tiles rather than repeats.
 */
export function wallTiles(shows: WallShow[]): WallTile[] {
  let next = 0;
  return Array.from({ length: WALL_SIZE }, (_, i): WallTile => {
    if (i === WALL_YOU_INDEX) return { kind: "you" };
    const duration = `${(6 + unit(i, 1) * 5).toFixed(2)}s`;
    // A negative delay starts each tile mid-cycle, so the wall is already alive on first paint.
    const delay = `${(-unit(i, 2) * 11).toFixed(2)}s`;
    const rest = (0.3 + ((i * 13) % 7) / 20).toFixed(2);
    const hot = unit(i, 3) < 0.09;
    const hue = (i * 47) % 360;
    const show = shows[next];
    if (show) {
      next += 1;
      return { kind: "show", show, hue, duration, delay, rest, hot };
    }
    return { kind: "blank", hue, duration, delay, rest, hot };
  });
}

export interface AttentionBar {
  /** Height in percent of the chart. */
  h: number;
  tone: "release" | "quiet" | "dlogos" | "dlogosLate";
}

const RELEASE_DAYS = new Set([3, 17]);
const AFTERGLOW_DAYS = new Set([4, 18]);

/** Four weeks of attention: two release-day spikes and twenty-six quiet days. */
export function barsToday(): AttentionBar[] {
  return Array.from({ length: 28 }, (_, i) => {
    if (RELEASE_DAYS.has(i)) return { h: 100, tone: "release" };
    if (AFTERGLOW_DAYS.has(i)) return { h: 34, tone: "quiet" };
    return { h: 4 + ((i * 7) % 5), tone: "quiet" };
  });
}

/** The same four weeks with a live nomination filling the gaps. */
export function barsWithDlogos(): AttentionBar[] {
  return Array.from({ length: 28 }, (_, i) => {
    if (RELEASE_DAYS.has(i)) return { h: 100, tone: "release" };
    const base = 26 + Math.round(i * 1.6) + ((i * 11) % 9);
    const h = AFTERGLOW_DAYS.has(i) ? Math.max(base, 48) : base;
    return { h, tone: i > 20 ? "dlogosLate" : "dlogos" };
  });
}

/** Whole-number counts with separators, the same on server and client. */
export function formatWhole(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/** A letter in any script. Built at runtime: the `u` flag postdates the ES5 target. */
const LETTER = new RegExp("\\p{L}", "u");

/**
 * Up to two initials from the letters in a name: "Ana Reyes" gives "AR".
 * Words without a letter (an emoji, a flag, "|") are skipped, so a name
 * decorated with symbols still gets clean initials.
 */
export function letterInitials(name: string): string {
  const firsts = name
    .split(/\s+/)
    .map((word) => word.match(LETTER)?.[0])
    .filter((c): c is string => !!c);
  if (firsts.length === 0) return "?";
  return (firsts.length === 1 ? firsts[0] : firsts[0] + firsts[firsts.length - 1]).toUpperCase();
}

/**
 * How the page names a real fan: first name and last initial ("Mira Kaplan"
 * gives "Mira K."), never a full surname. Words without a letter are skipped,
 * so "Olivia 🌐" stays "Olivia"; a name with no letters at all gives "", and
 * the caller finds that fan another name or another fan.
 */
export function shortName(name: string): string {
  const words = name.split(/\s+/).filter((word) => LETTER.test(word));
  if (words.length === 0) return "";
  if (words.length === 1) return words[0];
  const initial = words[words.length - 1].match(LETTER)?.[0] ?? "";
  return `${words[0]} ${initial.toUpperCase()}.`;
}
