import { COPY, type CampaignVoice } from "./content";

/**
 * The campaign panel's arithmetic, pure so a test can pin it. The panel is an
 * example and says so; what keeps it honest is that every figure follows from
 * one stated assumption (about 1 in 8 of the people you reach vote) and the
 * example's own numbers, so nothing on the card contradicts anything else on
 * it.
 *
 * The case strength is a picture of the idea the design argues: rallying alone
 * tops out at 70%, and a voice who speaks for your mission is what makes a
 * strong case.
 */

/** The rally slider, in people reached. */
export const RALLY = { min: 0, max: 20_000, step: 250, initial: 2_000 } as const;

/** "Assumes about 1 in 8 of them vote." The copy states this ratio; the two must agree. */
export const VOTE_SHARE = 1 / 8;

/** Campaign votes that make a strong case. */
const STRONG_CASE_VOTES = 1600;
/** Rallying with no voice in it caps the case here. */
const WITHOUT_VOICES = 0.7;

export interface CampaignResult {
  /** Votes your people add: reach times the vote share. */
  rallied: number;
  /** Votes the voices you called in add. */
  voiceVotes: number;
  /** Everything your campaign adds: rallied plus voices. */
  added: number;
  /** The nomination's votes with your campaign in. */
  votes: number;
  /** 0 to 1. */
  strength: number;
  /** Whole percent, for the meter. */
  pct: number;
  ready: boolean;
}

export function campaignResult(baseVotes: number, reached: number, voices: CampaignVoice[]): CampaignResult {
  const rallied = Math.round(Math.max(0, reached) * VOTE_SHARE);
  const voiceVotes = voices.reduce((sum, voice) => sum + voice.votes, 0);
  const added = rallied + voiceVotes;
  // Capped, not scaled: however far your people reach, the case is not strong until a voice is in
  // (the "ready" line names real voices, so it must never show with none).
  const strength = Math.min(voices.length > 0 ? 1 : WITHOUT_VOICES, added / STRONG_CASE_VOTES);
  const pct = Math.round(strength * 100);
  return { rallied, voiceVotes, added, votes: baseVotes + added, strength, pct, ready: pct >= 100 };
}

export type CaseLineKey = keyof typeof COPY.campaign.lines;

/** Every line the meter can show, weakest first (the card renders them all in one cell). */
export const CASE_LINE_ORDER: CaseLineKey[] = ["start", "building", "close", "ready"];

/** Which line sits under the meter. */
export function caseLineKey(pct: number): CaseLineKey {
  if (pct < 25) return "start";
  if (pct < 60) return "building";
  if (pct < 100) return "close";
  return "ready";
}

/** The line under the meter. */
export function caseLine(pct: number): string {
  return COPY.campaign.lines[caseLineKey(pct)];
}
