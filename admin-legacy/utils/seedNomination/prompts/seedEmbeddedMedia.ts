// utils/seedNomination/prompts/seedEmbeddedMedia.ts
//
// Prompt for seeding the "What People Are Saying" embedded media on a
// nomination page — viral X (Twitter) posts and YouTube clips relevant to
// THIS guest + THIS podcast pairing. Mirrors the V3 clips-highlights pattern,
// but scoped to a specific nomination instead of a podcast at large.
//
// Used with Grok-4 + web_search + x_search (X posts cannot be reliably found
// without x_search, which Claude does not have). The endpoint feeds the
// returned array straight into the modal's review/edit step.

import type { NominationContext } from "../context";

export function buildPrompt(ctx: NominationContext, itemCount = 5): string {
  const handleBare = ctx.nominee.xHandle.replace(/^@/, "");
  const podcastDesc = ctx.podcast.description || "(no description available)";
  return `NOMINATION: ${ctx.nominee.displayName} (@${handleBare}) on ${ctx.podcast.name}
PODCAST DESCRIPTION: ${podcastDesc}

TASK: Find viral X (Twitter) posts and YouTube clips that the public is sharing about ${ctx.nominee.displayName} or topics ${ctx.nominee.displayName} is associated with — content that would convince a fan of "${ctx.podcast.name}" that this guest belongs on the show.

Find a mix of:
- Recent X posts (threads, viral takes, debates) involving or about @${handleBare}
- YouTube clips of ${ctx.nominee.displayName} speaking on relevant topics, or reactions to their work
- Notable moments people are quoting or reacting to

Requirements:
- Only include real, existing content found via live search. Verify URLs resolve.
- Prioritise recent (last 12 months) and high-engagement content.
- Each item must be specific to ${ctx.nominee.displayName} — generic podcast highlights don't qualify.
- Mix platforms: aim for ~50/50 X posts vs YouTube clips.

Return EXACTLY ${itemCount} items.

Return ONLY a valid JSON array with this exact structure (no markdown, no explanation):
[
  {
    "url": "https://...",
    "description": "1-2 sentence note on why this is notable for the nomination",
    "platform": "x" | "youtube"
  }
]`;
}
