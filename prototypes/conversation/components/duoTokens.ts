import type { Duo, TopicTarget } from "./types";

// The debate prototype's red/blue corner identity (Ankit's call, 2026-07-28):
// speaker A = red corner, speaker B = blue corner, carried through the whole
// page — rings, perspective-card kickers, and the "For Sam"/"For Yann" pills.
const RED_GRADIENT = "linear-gradient(135deg, #fb7185, #e11d48, #9f1239)";
const BLUE_GRADIENT = "linear-gradient(135deg, #60a5fa, #2563eb, #1e3a8a)";

export function duoGradient(duo: Duo): string {
  return duo === "A" ? RED_GRADIENT : BLUE_GRADIENT;
}

export function duoGlowColor(duo: Duo): string {
  return duo === "A" ? "rgba(225,29,72,0.45)" : "rgba(37,99,235,0.45)";
}

/** Per-side text tint (perspective-card kickers etc.). */
export function duoTextClasses(duo: Duo): string {
  return duo === "A"
    ? "text-rose-600 dark:text-rose-300"
    : "text-blue-600 dark:text-blue-300";
}

/** Tint classes for the small "For Sam" / "For Yann" / "For both" pills. */
export function targetPillClasses(target: TopicTarget): string {
  if (target === "A") {
    return "bg-rose-50 text-rose-700 ring-1 ring-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";
  }
  if (target === "B") {
    return "bg-blue-50 text-blue-700 ring-1 ring-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300";
  }
  return "bg-gray-100 text-gray-600 ring-1 ring-gray-400/30 dark:bg-dld-white/10 dark:text-gray-300";
}

export function followersLabel(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
  return `${n}`;
}
