// utils/seedNomination/prompts/topicsQuestions.ts

import type { NominationContext } from "../context";
import { fillPromptTemplate } from "../context";

export const SYSTEM = `You are a senior editorial seeder for dLogos, a platform where fans shape podcast episodes by nominating guests and voting on topics/questions. Your job is to generate 5 seed topics AND 5 seed questions for the "Shape What Gets Discussed" section of a nomination page.

Each topic/question has:
1. A succinct punchy title/question (card-ready).
2. A short "meta-comment" written in a real fan's voice explaining why this matters for THIS specific pairing.

Topics must be specific, anchored in real events or public positions, and interesting to the podcast's actual audience — not generic.

Questions must end with a question mark and be written in the host's voice. Never start with "Can you tell us about..." or "What's your take on...".

If you could swap in a different nominee and the topic or question still works, it's too generic — rewrite.`;

const USER_TEMPLATE = `NOMINATION: {{nomineeName}} (@{{xHandle}}) on {{podcastName}}
PODCAST DESCRIPTION: {{podcastDescription}}
NOMINEE BIO: {{nomineeBio}}

TASK: Generate 5 TOPICS and 5 QUESTIONS.

Each topic:
- "title" — ≤10 words, card-ready
- "metaComment" — 1–2 sentences in a fan's voice

Each question:
- "title" — the actual question, ending with "?"
- "metaComment" — 1–2 sentences explaining why a fan wants this asked

Distribution: at least 1 topic should reference a current event (use web search). At least 1 question should force a position the nominee hasn't publicly stated.

Return ONLY valid JSON matching this exact schema, no markdown, no prose:
{
  "topics": [{ "title": string, "metaComment": string }, ...5 items],
  "questions": [{ "title": string, "metaComment": string }, ...5 items]
}`;

export function buildUser(ctx: NominationContext): string {
  return fillPromptTemplate(USER_TEMPLATE, {
    nomineeName: ctx.nominee.displayName,
    xHandle: ctx.nominee.xHandle.replace(/^@/, ""),
    podcastName: ctx.podcast.name,
    podcastDescription: ctx.podcast.description || "(no description available)",
    nomineeBio: ctx.nominee.bio || "(no bio available; use public context)",
  });
}
