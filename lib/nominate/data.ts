export type { LiveShow as Show, LiveSpeaker as Speaker } from "./liveData";

/**
 * What is left of this file, and why it is nearly empty.
 *
 * It used to derive SPEAKERS, SHOWS and PAIRINGS from the landing prototype's
 * frozen production pull, and those three arrays were the whole stage's source
 * of truth. The rails, the payoff and the next-up deck now read live endpoints
 * (see liveData.ts / useLiveRails.ts), so the arrays are gone rather than kept
 * as a fallback: this page WRITES votes, and a stale roster invites a vote on a
 * profile that may no longer exist. A load failure gets an explicit state.
 *
 * The type re-exports stay so that every `import type { Speaker } from "./data"`
 * across the components still reads naturally.
 */

/**
 * Starter lines for the "say why" step. Deliberately generic prompts rather
 * than pairing-specific claims: a canned sentence asserting why a real person
 * belongs on a real show would be us putting words in a fan's mouth about
 * someone who did not agree to them.
 */
export const WHY_PROMPTS: string[] = [
  "What would you want them asked?",
  "What do these two disagree about?",
  "Why now?",
];
