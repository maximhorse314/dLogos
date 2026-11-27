/**
 * Share Templates — tone metadata (labels, emoji, accents) for the nomination vote
 * card's five word sets. Codes, tokens and paths are the registry's (`registry.ts`).
 */

import type { ShareToneConfig, ShareToneId } from "./types";

/** The window a speaker's momentum card is measured over. Stated on the card. */
export const LIVE_MOMENTUM_WINDOW_DAYS = 90;

// ─── Tone Metadata ────────────────────────────────────────────────────────────

export const SHARE_TONES: Record<ShareToneId, ShareToneConfig> = {
  casual: {
    toneId: "casual",
    label: "Casual",
    emoji: "🗳️",
    colorAccent: "#3B82F6",
    tagline: "Shape the conversation",
  },
  thoughtful: {
    toneId: "thoughtful",
    label: "Thoughtful",
    emoji: "💭",
    colorAccent: "#8B5CF6",
    tagline: "Quality conversations matter",
  },
  rally: {
    toneId: "rally",
    label: "Rally",
    emoji: "🔥",
    colorAccent: "#F59E0B",
    tagline: "Join the movement",
  },
  hype: {
    toneId: "hype",
    label: "Hype",
    emoji: "🚀",
    colorAccent: "#EF4444",
    tagline: "Make it happen",
  },
  default: {
    toneId: "default",
    label: "Default",
    emoji: "🖼️",
    colorAccent: "#6B7280",
    tagline: "Share the conversation",
  },
};

export const SHARE_TONE_IDS: ShareToneId[] = [
  "casual",
  "thoughtful",
  "rally",
  "hype",
  "default",
];

export const DEFAULT_TONE: ShareToneId = "default";
