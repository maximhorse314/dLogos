// utils/seedNomination/prompts/seedComments.ts

import type { NominationContext } from "../context";
import { fillPromptTemplate } from "../context";

export const SYSTEM = `You are writing seed comments for the "What People Are Saying" thread on a dLogos nomination page. The comments are transparently attributed to the dLogos editorial team — they are NOT astroturfed as organic fan comments. They should model the quality and tone of discourse dLogos wants to cultivate.

Each seed comment must reference something specific to THIS pairing. If a comment could be moved to any other nomination without edits, it fails.`;

const USER_TEMPLATE = `NOMINATION: {{nomineeName}} (@{{xHandle}}) on {{podcastName}}
PODCAST DESCRIPTION: {{podcastDescription}}

TASK: Generate exactly 4 seed comments, each playing a different role:
1. The Case Maker — 2–4 sentences making the elevator pitch.
2. The Question Poser — 1–3 sentences posing a specific provocative question.
3. The Connector — 2–3 sentences connecting to another episode, appearance, or cultural conversation.
4. The Friendly Disagreement — 1–3 sentences expressing a nuanced take (support with skepticism).

Tone: conversational, intelligent, engaged. Real people writing about ideas — not marketing copy. Short sentences. Occasional incomplete thoughts.

Return ONLY valid JSON:
{
  "comments": [
    { "role": "case_maker", "content": string },
    { "role": "question_poser", "content": string },
    { "role": "connector", "content": string },
    { "role": "friendly_disagreement", "content": string }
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
