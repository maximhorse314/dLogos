import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { isDLogosEmail } from "@/utils/utils";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getAllPrompts, updatePrompt } from "@/services/airtableService";
import { ApiResponse } from "@/types/api";

// Default instructions used as fallbacks when Airtable has no entry.
// These are instructions-only — context blocks and output formats are injected by each endpoint at runtime.
const DEFAULT_PROMPTS: Record<string, string> = {
  zeitgeist: `Search the web for what's trending RIGHT NOW in the podcast and media world.

Look across:
- X/Twitter: trending topics, viral threads, hot takes
- Reddit: top discussions in r/podcasts, r/technology, r/science, r/worldnews
- YouTube: trending videos, viral interviews, popular podcast clips
- News: breaking stories, emerging trends, cultural moments

Cover:
1. Top trending news stories and cultural moments
2. Most-discussed podcast episodes and media content
3. Hot topics and debates on social media
4. Emerging trends in technology, science, politics, culture`,

  category_similar: `You are a podcast analyst. Based on the podcast info and context:

1. CATEGORIES: Pick 3-5 categories that best fit this podcast.
2. DESCRIPTION: Write a compelling 2-3 sentence description capturing its essence and appeal. Be engaging, not generic.
3. SIMILAR PODCASTS: Pick the 3 most similar podcasts from the candidates. For each, write a 1-sentence explanation of why fans of this podcast would enjoy it.`,

  episode_breakdown: `Insights: specific, factual, interesting or surprising takeaways that connect to current trends. Max 2 sentences each.
Questions: thought-provoking questions raised but not fully answered, or natural follow-ups a curious listener would want explored. Specific to the conversation, not generic.`,

  clips_highlights: `Search for viral clips, posts, and highlights related to this podcast on X (Twitter) and YouTube.

Find:
- Viral clips from recent episodes on YouTube
- Popular posts or threads about the podcast on X
- Fan-made highlight reels or commentary
- Notable moments that went viral

Requirements: only include real, existing content found via live search. Prioritise recent and viral content. Mix of YouTube clips and X posts.`,

  deep_dives: `Search the web for the best deep-dive resources related to this podcast and its topics.

Find high-quality resources such as:
- Reddit threads or subreddits with active discussion
- Discord servers or community hubs
- Blog posts or long-form articles about topics covered
- X threads providing deep analysis
- News articles adding context to recent episodes

Requirements: only include real, existing resources found via live search. Prioritise active communities and recent, high-quality content.`,
};

const UpdateSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(1),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method !== "GET" && req.method !== "PUT") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "PUT", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  // Admin check
  const supabase = createBackendSupabaseClient(req);
  let adminEmail: string | undefined;
  try {
    const { supabaseUserId, email } = await getDeepAuthUserIds(req);
    if (email) {
      adminEmail = email;
    } else if (supabaseUserId) {
      const { data: profile } = await supabase.from("profiles").select("email").eq("supabase_user_id", supabaseUserId).single();
      adminEmail = profile?.email;
    }
  } catch {
    return res.status(401).json(errorResponse("Authentication required"));
  }
  if (!adminEmail || !isDLogosEmail(adminEmail)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  if (req.method === "GET") {
    try {
      const airtablePrompts = await getAllPrompts();
      // Merge: Airtable overrides defaults
      const merged: Record<string, string> = { ...DEFAULT_PROMPTS, ...airtablePrompts };
      return res.status(200).json(successResponse(merged));
    } catch (error) {
      console.error("[prompts] GET error:", error);
      return res.status(200).json(successResponse(DEFAULT_PROMPTS));
    }
  }

  // PUT
  const bodyResult = UpdateSchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res.status(400).json(errorResponse(`Invalid parameters: ${bodyResult.error.message}`));
  }

  try {
    await updatePrompt(bodyResult.data.id, bodyResult.data.prompt);
    return res.status(200).json(successResponse({ id: bodyResult.data.id, updated: true }));
  } catch (error) {
    console.error("[prompts] PUT error:", error);
    return res.status(500).json(errorResponse("prompt_update_failed", "Couldn't update the prompt. Please try again."));
  }
}
