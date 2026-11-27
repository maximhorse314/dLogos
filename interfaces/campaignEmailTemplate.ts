export interface CampaignEmailTemplate {
  id: string;
  campaign_id: string;
  name: string;
  subject: string;
  html_template: string;
  is_active: boolean;
  trigger_type: "signature" | "milestone" | "manual";
  created_at: string;
  updated_at: string;
}

export interface CampaignEmailTemplateFormData {
  name: string;
  subject: string;
  html_template: string;
  trigger_type: CampaignEmailTemplate["trigger_type"];
  is_active: boolean;
}

export const EMAIL_TEMPLATE_VARIABLES = [
  { variable: "{{firstName}}", description: "Signer first name" },
  { variable: "{{lastName}}", description: "Signer last name" },
  { variable: "{{signatureCount}}", description: "Current signature count (formatted)" },
  { variable: "{{shareUrl}}", description: "Referral share URL" },
  { variable: "{{xShareUrl}}", description: "X/Twitter share intent URL" },
  { variable: "{{voiceUrl}}", description: "Voice recording URL" },
  { variable: "{{nominateUrl}}", description: "Nomination URL" },
  { variable: "{{gofundmeUrl}}", description: "GoFundMe donation link" },
  { variable: "{{campaignTitle}}", description: "Campaign/petition title" },
  { variable: "{{inviteCode}}", description: "Unique referral code" },
  { variable: "{{petitionUrl}}", description: "Petition page URL" },
] as const;

export type EmailTemplateVariable = typeof EMAIL_TEMPLATE_VARIABLES[number]["variable"];
