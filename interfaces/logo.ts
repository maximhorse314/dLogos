// interfaces
import type { LogoBacker } from "./backer";

interface LogoAsset {
  id: string;
  status: string;
  playback_id: string;
}

export interface LogoSpeakerInContract {
  addr: string;
  fee: number;
  handle: string;
  provider: string;
  status: number;
}

export interface TranscriptWord {
  end: number;
  text: string;
  start: number;
  speaker: string;
  confidence: number;
}

export interface Utterance {
  end: number;
  text: string;
  start: number;
  words: TranscriptWord[];
  speaker: string;
  confidence: number;
}
export interface Transcript {
  id: string;
  text: string;
  words: Array<{
    end: number;
    text: string;
    start: number;
    speaker: null | string;
    confidence: number | string;
  }>;

  status: string;
  topics: Array<string>;
  summary: string | null;
  chapters: string | null;
  entities: string | null;
  audio_url: string;
  punctuate: boolean;
  throttled: string | null;
  confidence: number;
  redact_pii: boolean;
  utterances: Utterance[] | null;
  word_boost: Array<string>;
  boost_param: string | null;
  format_text: boolean;
  speed_boost: boolean;
  webhook_url: string | null;
  audio_end_at: string | null;
  disfluencies: boolean;
  dual_channel: string | null;
  summary_type: string | null;
  webhook_auth: boolean;
  auto_chapters: boolean;
  custom_topics: boolean;
  language_code: string;
  summarization: boolean;
  summary_model: string | null;
  acoustic_model: string;
  audio_duration: number;
  content_safety: boolean;
  iab_categories: boolean;
  language_model: string;
  redact_pii_sub: string | null;
  speaker_labels: boolean;
  auto_highlights: boolean;
  custom_spelling: string | null;
  audio_start_from: string | null;
  entity_detection: boolean;
  filter_profanity: boolean;
  redact_pii_audio: boolean;
  speech_threshold: string | null;
  speakers_expected: string | null;
  language_detection: boolean;
  sentiment_analysis: boolean;
  redact_pii_policies: string | null;
  webhook_status_code: string | null;
  content_safety_labels: {
    status: string;
    results: Array<any>;
    summary: Record<string, string>;
  };
  iab_categories_result: {
    status: string;
    results: Array<any>;
    summary: Record<string, string>;
  };
  auto_highlights_result: string | null;
  redact_pii_audio_quality: string | null;
  webhook_auth_header_name: string | null;
  sentiment_analysis_results: string | null;
}

export interface SpeakerInDB {
  handle: string;
  acceptOrDeclineCount: number;
}

export interface Logo {
  owner: string;
  created_at: string;
  title: string;
  description: string;
  discussion: string;
  id: string;
  split_id?: string | null;
  backers: Array<LogoBacker>;
  asset: LogoAsset | null;
  tx_create: string;
  logo_id: number;
  owner_address: string;
  crowdfund_start: string;
  crowdfund_end: string;
  scheduled_date: string | null;
  asset_date: string | null;
  num_backers: number;
  nft_metadata: string;
  is_distributed: boolean;
  is_refunded: boolean;
  is_minted: boolean;
  tx_distribute: string;
  tx_mint: Array<string>;
  transcript: Transcript | null;
  topics: Array<string>;
  speakers: Array<SpeakerInDB>;
  crowdfunding_status: 0 | 1; // 0 -> DRAFT, 1 -> Created
  goal: string;
  tweets: Array<string>;
  minimal_pledge_amount: number;
  embed_urls: Array<string>;
  image_url: string;
  contract_address: string;
  backer_contract_address: string;
  distribution_step: 0 | 1 | 2;
  telegram_invite_link?: string;
  telegram_group_id?: string;
  upvotes?: number;
  hasVoted?: boolean;
}

export interface LogoInvitation {
  logo_id: number;
  id: number;
  title: string;
  owner_address: string;
  speakers: Array<string>;
  contract_address: string;
  backer_contract_address: string | null;
}

// S-TODO: Include this state in Logo structure and/or logos table
export interface LogoFromContract extends Logo {
  rejectionDeadline: bigint;
}

export interface VoteState {
  hasVoted: boolean;
  upvotes: number;
}
