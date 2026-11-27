// utils/seedNomination/prompts/updates.ts

import type { NominationContext } from "../context";
import { fillPromptTemplate } from "../context";

export const SYSTEM = `You are writing seed updates for the "Updates" timeline on a dLogos nomination page. Updates show momentum. Use emoji sparingly as category markers. Each update is 1–2 sentences max. Tone: factual and forward-leaning — reporting momentum, not begging for it.

"Things are heating up!" is not an update. "15 supporters in 48 hours since [event]" is. Reference real, dateable things only.`;

const USER_TEMPLATE = `NOMINATION: {{nomineeName}} (@{{xHandle}}) on {{podcastName}}
PODCAST DESCRIPTION: {{podcastDescription}}

TASK: Generate 2 initial seed updates for a newly-created nomination.
- Update 1: a creation announcement ("🚀 Nomination created: …")
- Update 2: a zeitgeist context hook ("📡 Why now: …") — use web search to cite something real and recent (last 30 days ideal).

Each update:
- "title" — optional, ≤200 chars; can be empty string
- "content" — 1–2 sentences, plain text, no markdown

Return ONLY valid JSON:
{
  "updates": [
    { "title": string, "content": string },
    { "title": string, "content": string }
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
