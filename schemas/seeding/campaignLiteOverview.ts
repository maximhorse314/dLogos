import { z } from "zod";

// Output of the Lite-tier Linear project overview generation. "Why this campaign" and
// "Lite campaign goal" are the two sections every campaign gets; the rest are situational
// — present only when the campaign's own context actually calls for them (a sensitive
// topic needs guardrails, a debate-format campaign needs a spine) — matching what the two
// real reference projects this was modeled on ("LITE CAMPAIGN: Dario Amodei x Hard Fork"
// had none of the optional sections; "LITE CAMPAIGN: Andrew Wilson x Candace Owens" had
// all three).
export const CampaignLiteOverviewSchema = z.object({
  why_this_campaign: z.string().min(1),
  lite_campaign_goal: z.string().min(1),
  editorial_guardrails: z.array(z.string().min(1)).default([]),
  debate_spine: z.string().default(""),
  proof_threshold: z.array(z.string().min(1)).default([]),
});

export type CampaignLiteOverview = z.infer<typeof CampaignLiteOverviewSchema>;
