import type { HostedPodcast } from "@/services/podcasts/types";
import { UserMetrics } from "./kol";

// Speaker-page section visibility/order/title overrides (profiles.page_config).
// Mirrors interfaces/podcast.ts's PodcastPageSection/PodcastPageConfig, scoped to
// what the speaker page actually needs (see lib/profile/sections.ts) — no
// whole-page hidden flag (the speaker page is ISR; see docs/tech-debt.md
// "Speaker page has no whole-page hide toggle").
export interface ProfilePageSection {
  id: string;
  visible: boolean;
  order: number;
  title?: string;
  subtitle?: string;
}

export interface ProfilePageConfig {
  sections?: ProfilePageSection[];
  /** Admin override of which view renders at this profile's URL — "speaker"
   *  forces the KOL view, "fan" forces the fan view. `null`/absent = no
   *  override; node_type (or the follower-count fallback) decides, unchanged.
   *  See lib/profile/viewOverride.ts, the single reader of this key. */
  view_override?: "speaker" | "fan" | null;
}

// Core user identity fields shared across different user types
export interface UserIdentity extends UserMetrics {
  id?: string;
  first_name?: string;
  last_name?: string;
  x_handle?: string;
  /** Profile slug (canonical URL segment). Preferred over x_handle for URL
   *  construction and POST endpoint routing — valid for X-less nominees too. */
  slug?: string | null;
  /** Transient discovery attribution (e.g. "web_search" when the speaker was
   *  just created from a web-people result). Analytics-only — never persisted. */
  discovery_source?: "web_search";
  username?: string;
  email?: string;
  wallet_address?: string;
  image_url?: string;
  bio?: string;
  x_follower_count?: number;
  seo_image_url?: string;
  website?: string;
  /** Admin-set display-name override (primarily speakers). When present, it
   *  takes precedence in generateDisplayName() so the custom title shows
   *  consistently on the page heading, SEO title, and default share image. */
  custom_title?: string | null;
  // Field categorization for podcast nominations (e.g., Bio, History, AI)
  fields?: string[];
  // The speaker's own categories (same 75-slug taxonomy as podcasts.categories).
  // A nomination's displayed category is derived on read as
  // podcasts.categories ∩ profiles.categories, falling back to these.
  categories?: string[];
  /** Freeform taxonomy tags (constants/taxonomy.ts), written by the same admin
   *  section as `categories`. Both speaker-page read paths carry it without extra
   *  plumbing — loadProfileWithActivity (ISR getStaticProps) selects "*" and returns
   *  the row as-is, and /api/v2/profiles/[username] spreads it. Anything that
   *  re-assembles a profile response field-by-field must list it explicitly. */
  tags?: string[];
}

export interface Profile extends UserIdentity {
  id: string;
  supabase_user_id?: string;
  dynamic_user_id?: string;
  created_at: string;
  updated_at: string;
  is_public?: boolean;
  reserved_x_handle?: string;
  bio_source?: "manual" | "ai";
  ai_research?: any;
  ai_updated_at?: string;
  research?: any;
  node_type?: "fan" | "kol" | "org";
  is_registered?: boolean;
  interests?: string[];
  /** The shows this person hosts (podcast_hosts), where the read includes them. */
  hosted_podcasts?: HostedPodcast[];
  /** Speaker's social links (JSONB, shape [{name,url}]). Seeded/managed via the
   *  speaker.socials seed section — see SpeakerHeroV3. */
  social_links?: Array<{ name: string; url: string }> | null;
  /** Speaker-page section visibility/order/title overrides — see
   *  ProfilePageConfig above and lib/profile/sections.ts. */
  page_config?: ProfilePageConfig | null;
}

export interface KOLSupporter extends Profile {
  total_support_count: number;
}

export interface KOLFavorite {
  id: string;
  profile_id: string;
  /** Canonical key for the favorited speaker (X-less speakers have no handle). */
  speaker_profile_id?: string | null;
  x_handle: string | null;
  comment?: string;
  created_at: string;
  updated_at: string;

  // profile details
  profile?: UserIdentity;

  // speaker details
  speaker?: UserIdentity;
}

/**
 * A favorited nomination — identified by (podcast_id, nominee_profile_id),
 * the same profile-keyed pair nomination_signatures uses (X-less safe).
 * Rows are auto-created on vote and removable independently of the vote.
 */
export interface NominationFavorite {
  id: string;
  profile_id: string;
  podcast_id: string;
  nominee_profile_id: string;
  created_at: string;
  updated_at: string;

  // enrichment from the GET route
  podcast?: {
    id: string;
    name: string | null;
    slug: string | null;
    image_url: string | null;
  } | null;
  nominee?: UserIdentity | null;
}

export interface PetitionSpeaker {
  id: string;
  petition_id?: string;
  name?: string;
  bio?: string;
  image_url?: string;
  relevance?: string;
  x_handle?: string;
  has_responded?: boolean;
  created_at?: string;
  updated_at?: string;

  // petition details
  petition?: Petition;
  petition_title?: string;
  petition_slug?: string;
  petition_hook?: string;
  petition_image_url?: string;
  petition_status?: "active" | "funded" | "expired" | "hidden" | "hot" | "crowdfunding";
}

export interface PetitionBacker {
  id?: string;
  petition_id: string;
  amount: number;
  created_at: string;
  backer_id?: string;
  session_id?: string;
  status?: "pending" | "confirmed" | "expired" | "failed";
  is_public?: boolean;

  // backer details
  backer?: UserIdentity;

  total_amount?: number;
  last_pledged_at?: string;

  // petition details
  petition?: Petition;
  petition_title?: string;
  petition_slug?: string;
  petition_image_url?: string;
  petition_status?: "active" | "funded" | "expired" | "hidden" | "hot" | "crowdfunding";
}

export interface PetitionBeneficiary {
  id: string;
  petition_id?: string;
  name: string;
  description: string;
  image_url?: string;
  x_handle?: string;
}

export interface Tweet {
  id: string;
  petition_id: string;
  tweet_id: string;
  username: string;
  content: string;
  created_at: string;
}

export interface MediaItem {
  type:
    | "youtube"
    | "twitter"
    | "video"
    | "audio"
    | "tiktok"
    | "instagram"
    | "reddit"
    | "facebook";
  url: string;
  index: number;
  title?: string;
  description?: string;
  thumbnail?: string;
  duration?: number;
  id?: string;
  _delete?: boolean;
}

export interface PetitionSignature {
  id: string;
  petition_id: string;
  signer_id: string;

  // signer details
  signer?: UserIdentity;

  amount?: number;
  comment?: string;
  display_name?: string;
  is_public?: boolean;
  notify_event?: boolean;
  is_featured?: boolean;
  invite_code?: string;
  referral_count?: number;
  created_at: string;
  updated_at: string;

  // petition details
  petition?: Petition;
  petition_title?: string;
  petition_slug?: string;
  petition_hook?: string;
  petition_image_url?: string;
  petition_status?: "active" | "funded" | "expired" | "hidden" | "hot" | "crowdfunding";
}

// export interface PetitionReferral {
//   id: string;
//   petition_id: string;
//   referrer_signature_id: string;
//   referred_signature_id: string;

//   // referrer details
//   referred_signature?: PetitionSignature;
//   referred_signer: UserIdentity;
  
//   referrer_invite_code: string;
//   created_at: string;
//   updated_at: string;
// }

export interface KeyAmplifier {
  signature_id: string;
  signer_id: string;
  display_name: string;
  signer_image?: string;
  signer_x_handle?: string;
  invite_code: string;
  referral_count: number;
  comment?: string;
  created_at: string;
}

export interface Petition {
  id: string;
  title: string;
  slug: string;
  hook?: string;
  description: string;
  image_url: string;
  current_amount: number;
  goal_amount: number;  
  creator_id: string;
  creator_name?: string;
  creator_image?: string;
  creator_handle?: string;
  status: "active" | "funded" | "expired" | "hidden" | "hot" | "crowdfunding";
  topics?: string[];
  media?: MediaItem[];
  speakers?: PetitionSpeaker[];
  backers?: PetitionBacker[];
  beneficiaries?: PetitionBeneficiary[];
  signatures?: PetitionSignature[];
  featured_signatures?: PetitionSignature[];
  creator?: Profile;
  total_signatures_count?: number;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
  scheduled_at?: string;
  location?: string;
  featured_index?: number;
}

export interface PetitionSummary {
  id: string;
  slug: string;
  title?: string;
  hook?: string;
  image_url?: string;
  created_at?: string;
  signed_at?: string;
}

export interface PublicProfile extends Profile {
  petitions: {
    proposed: any[];
    nominated_in: any[];
  };
  can_claim: boolean;
}

// Base interface for all user activities
export interface BaseUserActivity {
  activity_id: string;
  activity_timestamp: string;
}

// Specific activity type interfaces
export interface PledgeActivity extends BaseUserActivity {
  activity_type: "pledge";
  amount: number;
  petition_title: string;
  petition_description: string;
  petition_slug: string;
  petition_image_url?: string;
}

export interface PetitionSigningActivity extends BaseUserActivity {
  activity_type: "petition_signing";
  petition_title: string;
  petition_description: string;
  petition_slug: string;
  petition_image_url?: string;
}

export interface ReferralActivity extends BaseUserActivity {
  activity_type: "referral";
  petition_title: string;
  petition_description: string;
  petition_slug: string;
  petition_image_url?: string;
  referred_signer: UserIdentity;
}

export interface PodcastFavoriteActivity extends BaseUserActivity {
  activity_type: "podcast_favorite";
  podcast_name: string;
  podcast_slug: string;
  podcast_image_url?: string;
  podcast_description?: string;
}

export interface PodcastNominationVoteActivity extends BaseUserActivity {
  activity_type: "podcast_nomination_vote";
  podcast_name: string;
  podcast_slug: string;
  podcast_image_url?: string;
  nominee: UserIdentity;
  comment?: string;
}

export interface SpeakerFavoriteActivity extends BaseUserActivity {
  activity_type: "speaker_favorite";
  speaker: UserIdentity;
  comment?: string;
}

export interface NominationShareActivity extends BaseUserActivity {
  activity_type: "nomination_share";
  podcast_name: string;
  podcast_slug: string;
  podcast_image_url?: string;
  nominee: UserIdentity;
  platform: string;
}

export interface TopicCreationActivity extends BaseUserActivity {
  activity_type: "topic_creation";
  topic_id: string;
  topic_title: string;
  topic_type: "statement" | "question";
  podcast_name?: string;
  podcast_slug?: string;
  podcast_image_url?: string;
  nominee?: UserIdentity;
}

export interface TopicUpvoteActivity extends BaseUserActivity {
  activity_type: "topic_upvote";
  topic_id: string;
  topic_title: string;
  topic_type: "statement" | "question";
  podcast_name?: string;
  podcast_slug?: string;
  podcast_image_url?: string;
  nominee?: UserIdentity;
}

export interface TopicShareActivity extends BaseUserActivity {
  activity_type: "topic_share";
  topic_id: string;
  topic_title: string;
  topic_type: "statement" | "question";
  podcast_name?: string;
  podcast_slug?: string;
  podcast_image_url?: string;
  nominee?: UserIdentity;
  platform: string;
}

export interface TopicCommentActivity extends BaseUserActivity {
  activity_type: "topic_comment";
  topic_id: string;
  topic_title: string;
  topic_type: "statement" | "question";
  podcast_name?: string;
  podcast_slug?: string;
  podcast_image_url?: string;
  nominee?: UserIdentity;
  comment: string;
}

export interface VideoTestimonialActivity extends BaseUserActivity {
  activity_type: "video_testimonial";
  podcast_name?: string;
  podcast_slug?: string;
  podcast_image_url?: string;
  nominee?: UserIdentity;
}

// KOL-specific activity interfaces (activities received by KOLs)
export interface KOLPodcastNominationVoteActivity extends BaseUserActivity {
  activity_type: "podcast_nomination_vote";
  podcast_name: string;
  podcast_slug: string;
  podcast_image_url?: string;
  nominee?: UserIdentity;
  voter: UserIdentity;
  comment?: string;
}

export interface KOLSpeakerFavoriteActivity extends BaseUserActivity {
  activity_type: "speaker_favorite";
  fan: UserIdentity;
  comment?: string;
}

// Discriminated union of all activity types
export type UserActivity =
  | PledgeActivity
  | PetitionSigningActivity
  | ReferralActivity
  | PodcastFavoriteActivity
  | PodcastNominationVoteActivity
  | SpeakerFavoriteActivity
  | NominationShareActivity
  | TopicCreationActivity
  | TopicUpvoteActivity
  | TopicShareActivity
  | TopicCommentActivity
  | VideoTestimonialActivity;

// KOL activity types (received by KOLs)
export type KOLActivity = 
  | KOLPodcastNominationVoteActivity
  | KOLSpeakerFavoriteActivity;
