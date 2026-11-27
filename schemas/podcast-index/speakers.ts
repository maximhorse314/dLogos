// schemas/podcast-index/speakers.ts
/**
 * SHARED CONTRACT FILE (app + ops-runner). Imports zod only.
 *
 * Speaker resolution vocabulary (spec §4.4) and the outputs of the three
 * podcast index prompts (spec §6.2). The CHECK constraints in
 * 20261028120000_podcast_index_speakers.sql list the same values.
 */
import { z } from "zod";

export const SPEAKER_ROLES = [
  "host", "guest", "panelist", "correspondent", "moderator", "narrator",
  "announcer", "soundbite", "audience", "advertiser", "producer", "unknown",
] as const;
export type SpeakerRole = (typeof SPEAKER_ROLES)[number];

/** Roles that count as an appearance (spec §4.5). A host counts only off their own show. */
export const APPEARANCE_ROLES: readonly SpeakerRole[] = ["guest", "panelist", "correspondent", "moderator"];

export const SPEAKER_RESOLUTIONS = [
  "resolved", "ambiguous", "unmatched", "unnamed", "identifying", "needs_review", "not_found",
] as const;
export type SpeakerResolution = (typeof SPEAKER_RESOLUTIONS)[number];

export const RESOLUTION_METHODS = [
  "x_handle", "notes_link", "host_registry", "show_alias", "alias", "exact_name", "llm_tiebreak", "web_search", "manual",
] as const;
export type ResolutionMethod = (typeof RESOLUTION_METHODS)[number];

export const NAME_SOURCES = ["transcript", "title", "description", "feed_transcript", "host_registry", "manual"] as const;
export type NameSource = (typeof NAME_SOURCES)[number];

/** `episode.speakers`: per diarization label, a candidate key, a free name, or neither. */
export const SpeakerNamingSchema = z.object({
  speakers: z
    .array(
      z.object({
        label: z.string().min(1).max(80),
        candidate_key: z.string().max(10).nullable(),
        name: z.string().max(120).nullable(),
        role: z.enum(SPEAKER_ROLES),
        confidence: z.number().min(0).max(1),
        descriptor: z.string().max(300),
        evidence: z.string().max(500),
      }),
    )
    .max(40),
});
export type SpeakerNaming = z.infer<typeof SpeakerNamingSchema>;

/** `speakers.resolve_tiebreak`: profile A, profile B, or neither. */
export const SpeakerTiebreakSchema = z.object({
  choice: z.enum(["A", "B"]).nullable(),
  reason: z.string().max(400),
});
export type SpeakerTiebreak = z.infer<typeof SpeakerTiebreakSchema>;

/** `speakers.identify_pick`: the key of the matching web-search person and the headline phrase that supports it. */
export const IdentifyPickSchema = z.object({
  key: z.string().max(10).nullable(),
  phrase: z.string().max(300),
});
export type IdentifyPick = z.infer<typeof IdentifyPickSchema>;
