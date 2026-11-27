import { UserIdentity } from "./petition";

// Campaign status types
export type CampaignStatus = "active" | "paused" | "completed" | "archived";

// Video status types
export type CampaignVideoStatus = "pending" | "uploading" | "processing" | "ready" | "error";
export type CampaignVideoModerationStatus = "pending" | "approved" | "rejected";

// Media item for curated social embeds
export interface CampaignMediaItem {
  id: string;
  type: "twitter" | "reddit" | "youtube" | "tiktok" | "instagram" | "discord";
  url: string;
  index: number;
  title?: string;
}

// Source link item for "Sources" section
export interface CampaignSourceLink {
  id: string;
  title: string;
  url: string;
  source?: string; // e.g., "NBC News", "NPR"
  index: number;
}

// Share message for platform-specific social sharing
export interface CampaignShareMessage {
  platform: "x" | "whatsapp" | "threads" | "sms";
  message: string;
}

// Campaign update (organizer updates like GoFundMe)
export interface CampaignUpdate {
  id: string;
  campaign_id: string;
  display_name: string;
  content: string;
  created_at: string;
  updated_at: string;
}

// Campaign catalyst (Key Catalysts section)
export interface CampaignCatalyst {
  id: string;
  campaign_id: string;
  name: string;
  image_url?: string;
  social_url?: string;
  descriptor?: string;
  display_order: number;
  created_at: string;
  updated_at: string;
}

// Main campaign interface
export interface Campaign {
  id: string;
  slug: string;
  title: string;
  hook?: string;
  description?: string;
  gofundme_url?: string;
  gofundme_amount_raised?: number;
  gofundme_donor_count?: number;
  hero_image_url?: string;
  hero_video_url?: string;
  status: CampaignStatus;
  metadata?: Record<string, unknown>;
  media?: CampaignMediaItem[];
  sources?: CampaignSourceLink[];
  topics?: string[];
  signature_goal?: number;
  video_goal?: number;
  // Sharing & SEO fields
  seo_image_url?: string;
  spread_headline?: string;
  spread_context?: string;
  spread_cta?: string;
  share_messages?: CampaignShareMessage[];
  created_at: string;
  updated_at: string;
  deleted_at?: string;
}

// Campaign with counts (from RPC function)
export interface CampaignWithCounts extends Campaign {
  signature_count: number;
  video_count: number;
}

// Campaign signature
export interface CampaignSignature {
  id: string;
  campaign_id: string;
  signer_id?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  display_name?: string;
  is_public: boolean;
  is_featured?: boolean;
  comment?: string;
  ip_hash?: string;
  invite_code?: string;
  referrer_code?: string;
  chipped_in?: boolean;
  shared?: boolean;
  share_platform?: string;
  created_at: string;
  updated_at: string;

  // Optional joined profile data
  signer?: UserIdentity;
}

// Campaign video testimonial
export interface CampaignVideo {
  id: string;
  campaign_id: string;
  signature_id?: string;
  signer_id?: string;
  mux_upload_id?: string;
  mux_asset_id?: string;
  mux_playback_id?: string;
  status: CampaignVideoStatus;
  duration_seconds?: number;
  thumbnail_url?: string;
  is_featured: boolean;
  moderation_status: CampaignVideoModerationStatus;
  created_at: string;
  updated_at: string;

  // Optional joined data
  signature?: CampaignSignature;
  signer?: UserIdentity;
}

// Request/Response types for API

export interface CreateCampaignSignatureRequest {
  first_name: string;
  last_name: string;
  email: string;
  display_name?: string;
  is_public?: boolean;
  comment?: string;
  referrer_code?: string;
}

export interface CreateCampaignSignatureResponse {
  id: string;
  campaign_id: string;
  first_name: string;
  display_name: string;
  is_public: boolean;
  invite_code: string;
  created_at: string;
}

export interface UpdateCampaignSignatureRequest {
  comment?: string;
  chipped_in?: boolean;
  shared?: boolean;
  share_platform?: string;
}

export interface GetCampaignSignaturesParams {
  page?: number;
  limit?: number;
  public_only?: boolean;
  featured_only?: boolean;
}

export interface GetCampaignSignaturesResponse {
  signatures: CampaignSignature[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
}

export interface CreateVideoUploadRequest {
  signature_id?: string;
}

export interface CreateVideoUploadResponse {
  video_id: string;
  mux_upload_id: string;
  mux_upload_url: string;
}

export interface GetCampaignVideosParams {
  page?: number;
  limit?: number;
  status?: CampaignVideoModerationStatus;
  featured_only?: boolean;
}

export interface GetCampaignVideosResponse {
  videos: CampaignVideo[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
}

// Post-sign modal flow step (order: sign → chip-in → voice → spread → share)
export type CampaignFlowStep = "sign" | "chip-in" | "voice" | "spread" | "share";

// Flow state for tracking progress
export interface CampaignFlowState {
  currentStep: CampaignFlowStep;
  signature?: CampaignSignature;
  hasChippedIn: boolean;
  hasShared: boolean;
  sharePlatform?: string;
  videoId?: string;
  comment?: string;
}

// Voter info for nominations
export interface VoterInfo {
  name: string;
  voted_at: string;
}

// Campaign podcast nomination
export interface CampaignPodcastNomination {
  id: string;
  campaign_id: string;
  podcast_id: string;
  podcast_name: string;
  podcast_image_url?: string;
  podcast_slug?: string;
  vote_count: number;
  nominated_at: string;
  has_voted?: boolean; // Client-side flag for current user
  nominator_name?: string; // Who nominated this podcast
  voters?: VoterInfo[]; // Who voted for this nomination
}

// Campaign speaker
export interface CampaignSpeaker {
  id: string;
  campaign_id: string;
  profile_id?: string;
  x_handle?: string;
  display_name: string;
  title?: string;
  bio?: string;
  image_url?: string;
  is_featured: boolean;
  vote_count: number;
  created_at: string;
  has_voted?: boolean; // Client-side flag for current user
  nominator_name?: string; // Who nominated this speaker
  voters?: VoterInfo[]; // Who voted for this speaker
}

// API request/response types for nominations

export interface CreatePodcastNominationRequest {
  podcast_id: string;
  signature_id: string;
}

export interface CreatePodcastNominationResponse {
  id: string;
  campaign_id: string;
  podcast_id: string;
}

export interface VotePodcastRequest {
  signature_id: string;
}

export interface VoteSpeakerRequest {
  signature_id: string;
}

export interface CreateCampaignSpeakerRequest {
  profile_id?: string;
  x_handle?: string;
  display_name: string;
  title?: string;
  bio?: string;
  image_url?: string;
  is_featured?: boolean;
}

// Activity types for unified activity feed
export type CampaignActivityType =
  | "signature"
  | "comment"
  | "video"
  | "speaker_vote"
  | "podcast_vote";

// Unified activity item from get_campaign_recent_activity RPC
export interface CampaignActivity {
  id: string;
  activity_type: CampaignActivityType;
  actor_name: string;
  actor_image_url?: string;
  target_name?: string; // Speaker name or podcast name for votes
  target_image_url?: string; // Speaker or podcast image for votes
  comment?: string; // For comment activity type
  video_playback_id?: string; // For video activity type
  created_at: string;
}

// Campaign appearance (podcast episode discussing the campaign topic)
export interface CampaignAppearance {
  id: string;
  campaign_id: string;
  podcast_id: string;
  podcast_name: string;
  podcast_slug: string;
  podcast_image_url?: string;
  episode_id?: string;
  episode_name?: string;
  episode_image_url?: string;
  episode_audio_url?: string;
  episode_date_published?: number;
  episode_duration?: number;
  is_full_episode: boolean;
  start_timestamp_seconds?: number;
  end_timestamp_seconds?: number;
  display_order: number;
  created_at: string;
}

// Request types for managing campaign appearances
export interface CreateCampaignAppearanceRequest {
  podcast_id: string;
  episode_id?: string;
  episode_name?: string;
  episode_image_url?: string;
  episode_audio_url?: string;
  episode_date_published?: number;
  episode_duration?: number;
  is_full_episode?: boolean;
  start_timestamp_seconds?: number;
  end_timestamp_seconds?: number;
}

export interface UpdateCampaignAppearanceRequest {
  episode_name?: string;
  episode_image_url?: string;
  episode_audio_url?: string;
  is_full_episode?: boolean;
  start_timestamp_seconds?: number;
  end_timestamp_seconds?: number;
  display_order?: number;
  status?: "pending" | "approved" | "rejected";
}

// Voter info for campaign topics (more detailed than VoterInfo)
export interface CampaignTopicVoter {
  id: string;
  name: string;
  image_url?: string;
  voted_at: string;
}

// Campaign topic for speaker profile pages
export interface SpeakerCampaign {
  id: string;
  campaign_id: string;
  campaign_slug: string;
  campaign_title: string;
  campaign_hook?: string;
  campaign_image_url?: string;
  vote_count: number;
  has_voted?: boolean;
  voters?: CampaignTopicVoter[];
}

// Campaign topic for podcast pages
export interface PodcastCampaign {
  id: string;
  campaign_id: string;
  campaign_slug: string;
  campaign_title: string;
  campaign_hook?: string;
  campaign_image_url?: string;
  vote_count: number;
  has_voted?: boolean;
  voters?: CampaignTopicVoter[];
}
