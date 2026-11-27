import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import OpenAI from "openai";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { isDLogosEmail } from "@/utils/utils";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getPrompt, getZeitgeistCache, setZeitgeistCache } from "@/services/airtableService";
import { ApiResponse } from "@/types/api";

export const config = { maxDuration: 240 };

const grok = new OpenAI({
  apiKey: process.env.GROK_API_KEY,
  baseURL: "https://api.x.ai/v1",
});

const BodySchema = z.object({
  prompt_override: z.string().optional(),
  force_regenerate: z.boolean().optional().default(false),
});

// Instructions only — no output format (injected by code below)
const DEFAULT_INSTRUCTIONS = `Search the web for what's trending RIGHT NOW in the podcast and media world.

Look across:
- X/Twitter: trending topics, viral threads, hot takes
- Reddit: top discussions in r/podcasts, r/technology, r/science, r/worldnews
- YouTube: trending videos, viral interviews, popular podcast clips
- News: breaking stories, emerging trends, cultural moments

Cover:
1. Top trending news stories and cultural moments
2. Most-discussed podcast episodes and media content
3. Hot topics and debates on social media
4. Emerging trends in technology, science, politics, culture`;

// Output format injected by code — not editable via Airtable
const OUTPUT_FORMAT = `Return ONLY the briefing text (500–800 words), no JSON wrapping.`;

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

  const bodyResult = BodySchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res.status(400).json(errorResponse(`Invalid parameters: ${bodyResult.error.message}`));
  }

  const { prompt_override, force_regenerate } = bodyResult.data;

  try {
    // Check weekly cache first (unless force_regenerate or custom prompt)
    if (!force_regenerate && !prompt_override) {
      const cachedContent = await getZeitgeistCache();
      if (cachedContent) {
        console.log(`[zeitgeist] Cache hit — returning cached context (${cachedContent.length} chars)`);
        return res.status(200).json(successResponse({
          zeitgeist_context: cachedContent,
          cached: true,
        }));
      }
      console.log("[zeitgeist] Cache miss — generating fresh context via Grok...");
    } else {
      console.log(`[zeitgeist] Skipping cache: force_regenerate=${force_regenerate}, prompt_override=${!!prompt_override}`);
    }

    const airtablePrompt = await getPrompt("zeitgeist");
    const instructions = prompt_override || airtablePrompt || DEFAULT_INSTRUCTIONS;
    const prompt = instructions + "\n\n" + OUTPUT_FORMAT;
    console.log(`[zeitgeist] Using instructions from: ${prompt_override ? "prompt_override" : airtablePrompt ? "airtable" : "DEFAULT_INSTRUCTIONS"} (${instructions.length} chars)`);

    const response = await grok.responses.create({
      model: "grok-4",
      input: prompt,
      tools: [
        { type: "web_search" },
        { type: "x_search" },
      ],
    } as any);

    const content = response.output_text?.trim();
    if (!content) {
      return res.status(500).json(errorResponse("No content returned from Grok"));
    }

    await setZeitgeistCache(content);
    console.log(`[zeitgeist] Saved fresh context to Airtable (${content.length} chars)`);

    const usage = (response as any).usage;

    return res.status(200).json(successResponse({
      zeitgeist_context: content,
      cached: false,
      token_usage: usage ? {
        prompt_tokens: usage.input_tokens ?? usage.prompt_tokens ?? 0,
        completion_tokens: usage.output_tokens ?? usage.completion_tokens ?? 0,
        total_tokens: usage.total_tokens ?? ((usage.input_tokens ?? usage.prompt_tokens ?? 0) + (usage.output_tokens ?? usage.completion_tokens ?? 0)),
      } : null,
    }));
  } catch (error) {
    console.error("[zeitgeist] Error:", error);
    return res.status(500).json(errorResponse("zeitgeist_generate_failed", "Couldn't generate the zeitgeist. Please try again."));
  }
}
