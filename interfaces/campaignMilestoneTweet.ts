export interface CampaignMilestoneTweetConfig {
  id: string;
  enabled: boolean;
  test_mode: boolean;
  created_at: string;
  updated_at: string;
}

export interface CampaignMilestoneThreshold {
  id: string;
  signature_count: number;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface CampaignMilestoneTweetTemplate {
  id: string;
  name: string;
  template: string;
  is_default: boolean;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export type CampaignTweetStatus = "pending" | "sent" | "failed" | "test_mode";

export interface CampaignMilestoneTweetHistory {
  id: string;
  campaign_id: string;
  signature_count: number;
  milestone_threshold: number;
  template_id?: string;
  tweet_content: string;
  tweet_id?: string;
  status: CampaignTweetStatus;
  error_message?: string;
  is_test: boolean;
  created_at: string;
  updated_at: string;
  // Joined data for UI display
  campaign?: {
    title: string;
    slug: string;
    hero_image_url?: string;
  };
}

// Template variable types for validation and hints
export type CampaignTemplateVariable =
  | "{{campaign_title}}"
  | "{{signature_count}}"
  | "{{link}}";

export const CAMPAIGN_TEMPLATE_VARIABLES: {
  variable: CampaignTemplateVariable;
  description: string;
  example: string;
}[] = [
  {
    variable: "{{campaign_title}}",
    description: "Campaign title",
    example: "Justice for Renee",
  },
  {
    variable: "{{signature_count}}",
    description: "Current signature count",
    example: "500",
  },
  {
    variable: "{{link}}",
    description: "Link to the campaign page",
    example: "https://dlogos.xyz/campaigns/justice-for-renee",
  },
];

// API response types
export interface CampaignMilestoneTweetHistoryResponse {
  history: CampaignMilestoneTweetHistory[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

// Campaign option for dropdown selector
export interface CampaignOption {
  id: string;
  slug: string;
  title: string;
  signature_count: number;
}
