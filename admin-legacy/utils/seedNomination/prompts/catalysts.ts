// utils/seedNomination/prompts/catalysts.ts

import type { NominationContext } from "../context";
import { fillPromptTemplate } from "../context";

export const SYSTEM = `You are identifying potential Key Catalysts — individuals or organizations with public platforms who could credibly amplify a dLogos nomination. Only include catalysts with real, discoverable reasons for alignment with THIS specific pairing. Never include someone just because they are famous.`;

const USER_TEMPLATE = `NOMINATION: {{nomineeName}} (@{{xHandle}}) on {{podcastName}}
PODCAST DESCRIPTION: {{podcastDescription}}

TASK: Identify 3–5 Key Catalysts. For each:
- "name" — full name (≤200 chars)
- "descriptor" — short role label, e.g. "Tech Journalist", "Policy Expert" (≤100 chars)
- "social_url" — one verified public URL (X/Twitter profile preferred)
- "reason" — 1 sentence on why they align with this pairing

If you cannot verify a URL, return an empty string for "social_url" rather than fabricating.

Return ONLY valid JSON:
{
  "catalysts": [
    { "name": string, "descriptor": string, "social_url": string, "reason": string },
    ...
  ]
}`;

export function buildUser(ctx: NominationContext): string {
  return fillPromptTemplate(USER_TEMPLATE, {
    nomineeName: ctx.nominee.displayName,
    xHandle: ctx.nominee.xHandle.replace(/^@/, ""),
    podcastName: ctx.podcast.name,
    podcastDescription: ctx.podcast.description || "(no description available)",
  });
}
