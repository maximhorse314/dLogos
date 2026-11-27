import type { SectionId } from "./sections";

/**
 * `?stream=` (spec §5): how long each section's loader waits, so the streaming is visible in a
 * demo. "slow" stretches it for the room; "off" renders everything in one pass.
 */
export const STREAM_PROFILES = ["off", "normal", "slow"] as const;
export type StreamProfile = (typeof STREAM_PROFILES)[number];

export function parseStreamProfile(raw: string | string[] | undefined): StreamProfile {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "off" || value === "slow" ? value : "normal";
}

/** Sections land out of page order on purpose; the briefing lands last (the agent at work). */
export const BASE_DELAY_MS: Record<SectionId, number> = {
  conversations: 320,
  requested: 560,
  topics: 760,
  causes: 980,
  fans: 1180,
  live: 1380,
  intelligence: 2200,
};

export const SLOW_FACTOR = 2.5;

export function sectionDelayMs(section: SectionId, profile: StreamProfile): number {
  if (profile === "off") return 0;
  const base = BASE_DELAY_MS[section];
  return profile === "slow" ? Math.round(base * SLOW_FACTOR) : base;
}
