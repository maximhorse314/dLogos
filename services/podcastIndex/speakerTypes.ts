import type { JobLane, NameSource, ResolutionMethod, SpeakerResolution, SpeakerRole } from "@/schemas/podcast-index";
import type { PersonRow } from "@/services/profiles";

/**
 * The shapes the index's speaker functions own (docs/features/podcast-index/architecture.md): what
 * the speakers job reads and writes, the identification queue, and the /admin review panes.
 * Type-only: the review panes import them in the browser.
 */

/** A person as speaker resolution scores them: the person row plus the categories it overlaps a show's. */
export interface SpeakerProfile extends PersonRow {
  categories: string[] | null;
}

export interface SpeakerEpisode {
  id: string;
  podcast_id: string;
  title: string;
  description: string | null;
  /** ISO. */
  date_published: string | null;
  podcast_name: string | null;
  podcast_categories: string[];
}

export interface SpeakerSegmentRow {
  idx: number;
  start_ms: number;
  end_ms: number | null;
  speaker: string | null;
  speaker_label: string | null;
  text: string;
}

export interface ExistingSpeakerRow {
  id: string;
  label: string | null;
  name: string;
  profile_id: string | null;
  locked: boolean;
}

export interface AliasMatch {
  alias: string;
  alias_norm: string;
  profile: SpeakerProfile;
}

export type IdentifyStatus = "queued" | "running" | "done" | "failed";
export type IdentifyOutcome = "linked" | "needs_review" | "not_found";

export interface IdentifyState {
  name_norm: string;
  status: IdentifyStatus;
  outcome: IdentifyOutcome | null;
  profile_id: string | null;
  identity: unknown;
}

/** One voice of an episode as the speakers job writes it (`writeEpisodeSpeakers`). */
export interface SpeakerRowWrite {
  label: string;
  name: string;
  name_norm: string;
  role: SpeakerRole;
  speaking_ms: number;
  turns: number;
  first_spoken_ms: number;
  name_source: NameSource;
  profile_id: string | null;
  resolution: SpeakerResolution;
  resolution_method: ResolutionMethod | null;
  confidence: number | null;
  candidates: unknown;
  evidence: string | null;
  descriptor: string | null;
  identity: unknown;
}

/** A name the speakers job asks the identification queue to search for. */
export interface IdentifyRequest {
  podcast_id: string;
  name_norm: string;
  name: string;
  descriptor: string | null;
  episode_id: string;
}

/** A claimed identification. */
export interface IdentifyItem {
  podcast_id: string;
  name_norm: string;
  name: string;
  descriptor: string | null;
  episode_id: string | null;
  lane: JobLane;
  attempts: number;
}

/** An episode row waiting on its show's identification. */
export interface IdentifyGroupRow {
  id: string;
  episode_id: string;
  name: string;
  name_source: NameSource;
  descriptor: string | null;
}

export interface IdentifyRowUpdate {
  id: string;
  profile_id: string | null;
  resolution: SpeakerResolution;
  resolution_method: ResolutionMethod | null;
  confidence: number | null;
  identity: unknown;
}

// The /admin "Podcast index" review panes.

export interface ReviewCandidate {
  profile_id: string;
  score: number;
  name: string;
  slug: string | null;
}

export interface ReviewEpisode {
  episode_id: string;
  title: string;
  published_at: string | null;
}

export interface AmbiguousRow {
  id: string;
  podcast_id: string;
  podcast_name: string;
  episode_id: string;
  episode_title: string;
  published_at: string | null;
  name: string;
  role: string;
  speaking_ms: number | null;
  evidence: string | null;
  descriptor: string | null;
  candidates: ReviewCandidate[];
}

export interface UnmatchedGroup {
  /** One row of the group; a decision applies to the whole group (show + name). */
  row_id: string;
  podcast_id: string;
  podcast_name: string;
  name_norm: string;
  name: string;
  resolution: "unmatched" | "not_found";
  rows: number;
  episodes: ReviewEpisode[];
}

export interface SpeakerReview {
  ambiguous: AmbiguousRow[];
  unmatched: UnmatchedGroup[];
}

export interface IdentityPerson {
  name: string;
  headline: string;
  profiles: Array<{ platform: string; url: string }>;
}

export interface IdentityGroup {
  row_id: string;
  podcast_id: string;
  podcast_name: string;
  episode_title: string;
  name: string;
  descriptor: string | null;
  rows: number;
  person: IdentityPerson | null;
  existing: ReviewCandidate[];
}

export interface HostSuggestion {
  podcast_id: string;
  podcast_name: string;
  profile_id: string;
  name: string;
  slug: string | null;
  episodes_with: number;
  episodes_checked: number;
}

export type AliasKind = "first_name_on_show" | "confirmed" | "nickname";

/** A review decision's answer: how many rows it changed, and under which name. */
export interface LinkedGroup {
  linked: number;
  name: string;
}
