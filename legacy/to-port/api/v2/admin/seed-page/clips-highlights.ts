import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import OpenAI from "openai";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { isDLogosEmail } from "@/utils/utils";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getPrompt } from "@/services/airtableService";
import { ApiResponse } from "@/types/api";

export const config = { maxDuration: 240 };

const grok = new OpenAI({
  apiKey: process.env.GROK_API_KEY,
  baseURL: "https://api.x.ai/v1",
});

const BodySchema = z.object({
  podcast_id: z.string().uuid(),
  zeitgeist_context: z.string().optional().default(""),
  prompt_override: z.string().optional(),
  item_count: z.number().int().min(1).max(20).optional().default(6),
});

// Instructions only — context block and output format injected by code
const DEFAULT_INSTRUCTIONS = `Search for viral clips, posts, and highlights related to this podcast on X (Twitter) and YouTube.

Find:
- Viral clips from recent episodes on YouTube
- Popular posts or threads about the podcast on X
- Fan-made highlight reels or commentary
- Notable moments that went viral

Requirements: only include real, existing content found via live search. Prioritise recent and viral content. Mix of YouTube clips and X posts.`;

// Output format injected by code — includes item count, never editable via Airtable
function buildOutputFormat(itemCount: number): string {
  return `Find exactly ${itemCount} items.

Return a JSON array with this exact structure:
[
  {
    "url": "https://...",
    "title": "Clip/post title",
    "platform": "youtube" | "x",
    "description": "Brief description of why this is notable",
    "thumbnail": "https://..." (optional, for YouTube use https://img.youtube.com/vi/{VIDEO_ID}/0.jpg)
  }
]

Return ONLY valid JSON array, no markdown or explanation.`;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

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

  const bodyResult = BodySchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res.status(400).json(errorResponse(`Invalid parameters: ${bodyResult.error.message}`));
  }

  const { podcast_id, zeitgeist_context, prompt_override, item_count } = bodyResult.data;

  try {
    const { data: podcast, error: podcastError } = await supabase
      .from("podcasts")
      .select("id, name, host")
      .eq("id", podcast_id)
      .single();

    if (podcastError || !podcast) {
      return res.status(404).json(errorResponse("Podcast not found"));
    }

    // Context block — injected by code, never editable via Airtable
    const contextBlock = `PODCAST: ${podcast.name}
HOST: ${podcast.host || "Unknown"}

CURRENT TRENDS:
${zeitgeist_context}`;

    const airtablePrompt = await getPrompt("clips_highlights");
    const instructions = prompt_override || airtablePrompt || DEFAULT_INSTRUCTIONS;
    const prompt = contextBlock + "\n\n" + instructions + "\n\n" + buildOutputFormat(item_count);

    console.log(`[clips-highlights] Searching for clips for ${podcast.name}`);

    const response = await grok.responses.create({
      model: "grok-4",
      input: prompt,
      tools: [
        { type: "web_search" },
        { type: "x_search" },
      ],
    } as any);

    const rawContent = response.output_text?.trim();
    if (!rawContent) {
      return res.status(500).json(errorResponse("No content returned from Grok"));
    }

    // Parse JSON array
    const jsonStr = rawContent.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      // Try to extract array from wrapper object
      const match = jsonStr.match(/\[[\s\S]*\]/);
      parsed = match ? JSON.parse(match[0]) : [];
    }

    const clips = Array.isArray(parsed) ? parsed : (parsed?.clips || parsed?.highlights || []);

    const usage = (response as any).usage;

    return res.status(200).json(successResponse({
      clips: clips.slice(0, item_count),
      token_usage: usage ? {
        prompt_tokens: usage.input_tokens ?? usage.prompt_tokens ?? 0,
        completion_tokens: usage.output_tokens ?? usage.completion_tokens ?? 0,
        total_tokens: usage.total_tokens ?? ((usage.input_tokens ?? usage.prompt_tokens ?? 0) + (usage.output_tokens ?? usage.completion_tokens ?? 0)),
      } : null,
    }));
  } catch (error) {
    console.error("[clips-highlights] Error:", error);
    return res.status(500).json(errorResponse("clips_find_failed", "Couldn't find clips. Please try again."));
  }
}
