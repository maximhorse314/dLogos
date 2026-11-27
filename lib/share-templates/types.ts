/**
 * Share Templates — Type Definitions
 *
 * The tone vocabulary (the nomination vote card's five word sets). The share
 * images themselves are typed by the registry (`registry.ts`).
 */

// ─── Tone Types ──────────────────────────────────────────────────────────────

export type ShareToneId = "casual" | "thoughtful" | "rally" | "hype" | "default";

export interface ShareToneConfig {
  toneId: ShareToneId;
  label: string;
  emoji: string;
  /** Accent color hex — used for the top-edge bar and velocity dot on preview cards */
  colorAccent: string;
  /** Short tagline shown in the branding line of the preview card */
  tagline: string;
}
