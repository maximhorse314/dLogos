/** Types owned by the media service: nomination videos and voice, embedded media, transcription. */

export type VideoStatus = "pending" | "uploading" | "processing" | "ready" | "error";
export type VideoModerationStatus = "pending" | "approved" | "rejected";
export type MediaType = "video" | "audio";

/** One nomination video as the Featured Videos section renders it (the sections bundle's shape). */
export interface NominationVideo {
  id: string;
  podcast_id: string;
  x_handle: string;
  signature_id: string | null;
  media_type: MediaType;
  mux_upload_id: string | null;
  mux_playback_id: string | null;
  mux_asset_id: string | null;
  status: VideoStatus;
  moderation_status: VideoModerationStatus;
  rejection_reason: string | null;
  is_featured: boolean;
  created_at: string;
  signature?: {
    id: string;
    first_name: string;
    last_name: string;
    display_name: string | null;
    signer?: { id: string; avatar_url?: string | null } | null;
  } | null;
}

/** A nomination: the show's id and the nominee as a URL names them (profile slug, id, or a legacy handle). */
export interface PairRef {
  podcastId: string;
  nominee: string;
}

/** The signed-in viewer, from the identity cookie (`guard`'s `viewer`). */
export interface MediaActor {
  profileId: string;
  email: string;
}

/** A minted Mux direct upload: the browser sends the bytes to `uploadUrl` (UpChunk), never to us. */
export interface MediaUpload {
  videoId: string;
  uploadUrl: string;
}

/** What the uploader's poll reads while Mux processes the take. */
export interface MediaStatus {
  status: VideoStatus;
  playbackId: string | null;
  moderationStatus: VideoModerationStatus;
}

/** The Mux webhook events the app acts on (the body Mux signs). */
export interface MuxEvent {
  type: string;
  data: {
    id: string;
    upload_id?: string;
    playback_ids?: Array<{ id: string; policy: string }>;
    status?: string;
    duration?: number;
    errors?: unknown;
  };
}

export type EmbeddedAssetType = "media" | "link";
export type EmbeddedStatus = "pending" | "approved" | "rejected";

/** One embedded media row (a clip, a post, a link) as the Admin Hub's Manage lists it. */
export interface EmbeddedMediaRow {
  id: string;
  assetUrl: string;
  description: string | null;
  assetType: EmbeddedAssetType;
  status: EmbeddedStatus;
  showOnPodcast: boolean;
  showOnSpeaker: boolean;
  showOnNomination: boolean;
  order: number;
  createdAt: string | null;
}

/** Where an embedded item shows, and on whose page. */
export interface EmbeddedPlacement {
  podcastId: string | null;
  nomineeProfileId: string | null;
  showOnPodcast: boolean;
  showOnSpeaker: boolean;
  showOnNomination: boolean;
}

/** A transcribed take. */
export interface Transcript {
  text: string;
  wordCount: number;
}
