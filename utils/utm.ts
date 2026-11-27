// Generate UTM parameters with campaign

export interface UTMParameters {
  campaign: string;
  source?: string;
  medium?: string;
  term?: string;
  content?: string;
}

export interface UTMParametersWithoutCampaign {
  source?: string;
  medium?: string;
  term?: string;
  content?: string;
}

export type SupportedPlatform = 
  | "X" 
  | "Twitter" 
  | "Facebook" 
  | "WhatsApp" 
  | "Messenger" 
  | "LinkedIn" 
  | "Email" 
  | "Nextdoor" 
  | "copy" 
  | "native_share";

export interface UtmCampaignFields {
  "End Date"?: string;
  "Name"?: string;
  "Start Date"?: string;
  "Status"?: "In progress" | "Not started" | "Completed" | string;
}

export interface UtmCampaign {
  id: string;
  createdTime: string;
  fields: UtmCampaignFields;
}

export const DEFAULT_CAMPAIGN: UtmCampaign = {
  id: "default",
  createdTime: new Date().toISOString(),
  fields: {
    Name: "dLogos",
    Status: "In progress",
  },
};

const PLATFORM_CONFIG: Record<SupportedPlatform, { medium: string; source?: string }> = {
  "X": { medium: "social", source: "x" },
  "Twitter": { medium: "social", source: "twitter" },
  "Facebook": { medium: "social", source: "facebook" },
  "WhatsApp": { medium: "messaging", source: "whatsapp" },
  "Messenger": { medium: "messaging", source: "messenger" },
  "LinkedIn": { medium: "social", source: "linkedin" },
  "Email": { medium: "email", source: "email" },
  "Nextdoor": { medium: "social", source: "nextdoor" },
  "copy": { medium: "social" },
  "native_share": { medium: "native_share" }
};

export function buildUTMUrl(
  baseUrl: string,
  platform: SupportedPlatform,
  campaign: string,
  customParams?: Partial<UTMParametersWithoutCampaign>
): string {
  try {
    const url = new URL(baseUrl);
    const platformConfig = PLATFORM_CONFIG[platform];

    url.searchParams.set("utm_campaign", campaign);
    url.searchParams.set("utm_medium", customParams?.medium ?? platformConfig.medium);

    if (customParams?.source) {
      url.searchParams.set("utm_source", customParams.source);
    } else if (platformConfig.source) {
      url.searchParams.set("utm_source", platformConfig.source);
    }

    if (customParams?.term) url.searchParams.set("utm_term", customParams.term);
    if (customParams?.content) url.searchParams.set("utm_content", customParams.content);

    return url.toString();
  } catch (error) {
    console.error("Error generating UTM URL (sync):", error);
    return baseUrl;
  }
}
