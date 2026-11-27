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
import { createConcurrencyLimiter } from "@/utils/asyncQueue";
import { CATEGORY_LABELS } from "@/constants/categories";

export const config = { maxDuration: 240 };

const CHUNK_SIZE = 25000;
const MAX_CONCURRENT_CHUNKS = 5;

const grok = new OpenAI({
  apiKey: process.env.GROK_API_KEY,
  baseURL: "https://api.x.ai/v1",
});

const BodySchema = z.object({
  podcast_id: z.string().uuid(),
  episode_guid: z.string().min(1),
  transcript: z.string().min(100, "Transcript too short"),
  zeitgeist_context: z.string().optional(),
  prompt_override: z.string().optional(),
  podcast_categories: z.array(z.string()).optional(),
});

function chunkTranscript(text: string, chunkSize: number = CHUNK_SIZE): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += chunkSize) {
    chunks.push(text.slice(i, i + chunkSize));
  }
  return chunks.filter(Boolean);
}

const CATEGORY_VOCAB = CATEGORY_LABELS.join(", ");

// Instructions only — quality criteria for insights and questions.
// Context (zeitgeist, transcript) and output format are injected by the stage prompts below.
const DEFAULT_INSTRUCTIONS = `Insights: specific, factual, interesting or surprising takeaways that connect to current trends. Max 2 sentences each.
Questions: thought-provoking questions raised but not fully answered, or natural follow-ups a curious listener would want explored. Specific to the conversation, not generic.`;

// Stage prompts — context and output format are code-owned.
// {{instructions}} is replaced with the Airtable/override quality criteria at runtime.
const SINGLE_CHUNK_PROMPT = `You are an expert podcast analyst. Analyze the transcript below and extract exactly 3 key insights and 3 unanswered questions.

ZEITGEIST CONTEXT:
{{zeitgeist_context}}

TRANSCRIPT:
{{transcript}}

QUALITY CRITERIA:
{{instructions}}

Return a JSON object:
{
  "insights": [
    { "text": "The insight (1-2 sentences)", "tags": ["Tag1", "Tag2"] }
  ],
  "unansweredQuestions": [
    { "text": "The unanswered question?" }
  ]
}

Requirements:
- Exactly 3 insights and 3 questions
- Insights: each with 1-2 tags chosen from this vocabulary: ${CATEGORY_VOCAB}. Use only these values.
- Return ONLY valid JSON, no markdown`;

const CHUNK_PROMPT = `You are an expert podcast analyst. Analyze this transcript CHUNK. Extract exactly:

1. ONE KEY INSIGHT: The most interesting, surprising, or important takeaway from this chunk relevant to the zeitgeist. Max 2 sentences. Include 1-2 tags chosen from this vocabulary: ${CATEGORY_VOCAB}. Use only these values.

2. ONE UNANSWERED QUESTION: A thought-provoking question raised but not fully answered, or a natural follow-up a curious listener would want explored.

ZEITGEIST CONTEXT:
{{zeitgeist_context}}

TRANSCRIPT CHUNK:
{{chunk}}

QUALITY CRITERIA:
{{instructions}}

Return a JSON object:
{
  "insight": { "text": "The insight (1-2 sentences)", "tags": ["Tag1", "Tag2"] },
  "question": { "text": "The unanswered question?" }
}

Return ONLY valid JSON, no markdown.`;

const NARROW_PROMPT = `You are an expert podcast analyst. Given the ZEITGEIST CONTEXT and a list of insights and questions extracted from different parts of a podcast transcript, select the BEST 3 insights and BEST 3 questions.

QUALITY CRITERIA:
{{instructions}}

ZEITGEIST CONTEXT:
{{zeitgeist_context}}

INSIGHTS (pick top 3):
{{insights_json}}

QUESTIONS (pick top 3):
{{questions_json}}

Return a JSON object:
{
  "insights": [
    { "text": "The insight text", "tags": ["Tag1", "Tag2"] }
  ],
  "unansweredQuestions": [
    { "text": "The question?" }
  ]
}

Return ONLY valid JSON, no markdown.`;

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

  const { transcript, zeitgeist_context, prompt_override, podcast_categories } = bodyResult.data;

  try {
    const zeitgeist = zeitgeist_context || "No zeitgeist context available.";

    // Load quality criteria instructions
    const airtablePrompt = await getPrompt("episode_breakdown");
    let instructions = prompt_override || airtablePrompt || DEFAULT_INSTRUCTIONS;

    // Inject podcast-specific category priority when provided
    if (podcast_categories?.length) {
      instructions += `\nPrioritize these podcast-specific categories when tagging: ${podcast_categories.join(", ")}. Use other categories from the vocabulary only when clearly more relevant.`;
    }

    let chunks = chunkTranscript(transcript);

    console.log(`[episode-breakdown] ${chunks.length} chunk(s) (${transcript.length} chars)`);

    // Single-chunk path: direct extraction of 3 insights + 3 questions
    if (chunks.length === 1) {
      const prompt = SINGLE_CHUNK_PROMPT
        .replace("{{zeitgeist_context}}", zeitgeist)
        .replace("{{transcript}}", transcript)
        .replace("{{instructions}}", instructions);

      const completion = await grok.chat.completions.create({
        model: "grok-4",
        messages: [{ role: "user", content: prompt }],
      });

      const rawContent = completion.choices?.[0]?.message?.content?.trim();
      if (!rawContent) {
        return res.status(500).json(errorResponse("No content returned from Grok"));
      }

      const jsonStr = rawContent.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
      const parsed = JSON.parse(jsonStr);

      const usage = completion.usage;

      return res.status(200).json(successResponse({
        insights: (parsed.insights || []).slice(0, 3),
        unansweredQuestions: (parsed.unansweredQuestions || []).slice(0, 3),
        token_usage: usage ? {
          prompt_tokens: usage.prompt_tokens ?? 0,
          completion_tokens: usage.completion_tokens ?? 0,
          total_tokens: usage.total_tokens ?? ((usage.prompt_tokens ?? 0) + (usage.completion_tokens ?? 0)),
        } : null,
      }));
    }

    // Multi-chunk path: extract 1 insight + 1 question per chunk, then narrow to top 3
    console.log(`[episode-breakdown] ${chunks.length} chunks, extracting 1 per chunk then narrowing`);

    const limit = createConcurrencyLimiter(MAX_CONCURRENT_CHUNKS);

    const chunkPromises = chunks.map((chunk) =>
      limit(async () => {
        const prompt = CHUNK_PROMPT
          .replace("{{zeitgeist_context}}", zeitgeist)
          .replace("{{chunk}}", chunk)
          .replace("{{instructions}}", instructions);
        const completion = await grok.chat.completions.create({
          model: "grok-4",
          messages: [{ role: "user", content: prompt }],
        });
        const rawContent = completion.choices?.[0]?.message?.content?.trim();
        if (!rawContent) return null;
        const jsonStr = rawContent.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
        const parsed = JSON.parse(jsonStr);
        return {
          insight: parsed.insight,
          question: parsed.question,
          usage: completion.usage,
        };
      })
    );

    const chunkResults = (await Promise.all(chunkPromises)).filter(Boolean) as Array<{
      insight: { text: string; tags?: string[] };
      question: { text: string };
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    }>;

    if (chunkResults.length === 0) {
      return res.status(500).json(errorResponse("No chunk results from Grok"));
    }

    const insights = chunkResults.map((r) => r.insight).filter((i) => i?.text);
    const questions = chunkResults.map((r) => r.question).filter((q) => q?.text);

    let finalInsights = insights;
    let finalQuestions = questions;
    let narrowUsage = null;

    if (insights.length > 3 || questions.length > 3) {
      const narrowPrompt = NARROW_PROMPT
        .replace("{{instructions}}", instructions)
        .replace("{{zeitgeist_context}}", zeitgeist)
        .replace("{{insights_json}}", JSON.stringify(insights, null, 2))
        .replace("{{questions_json}}", JSON.stringify(questions, null, 2));
      const narrowCompletion = await grok.chat.completions.create({
        model: "grok-4",
        messages: [{ role: "user", content: narrowPrompt }],
      });
      const narrowRaw = narrowCompletion.choices?.[0]?.message?.content?.trim();
      if (narrowRaw) {
        const narrowJsonStr = narrowRaw.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
        const narrowParsed = JSON.parse(narrowJsonStr);
        finalInsights = narrowParsed.insights || [];
        finalQuestions = narrowParsed.unansweredQuestions || [];
        narrowUsage = narrowCompletion.usage;
      }
    }

    const totalUsage = chunkResults.reduce(
      (acc, r) => ({
        prompt_tokens: (acc.prompt_tokens ?? 0) + (r.usage?.prompt_tokens ?? 0),
        completion_tokens: (acc.completion_tokens ?? 0) + (r.usage?.completion_tokens ?? 0),
      }),
      { prompt_tokens: 0, completion_tokens: 0 }
    );
    if (narrowUsage) {
      totalUsage.prompt_tokens += narrowUsage.prompt_tokens ?? 0;
      totalUsage.completion_tokens += narrowUsage.completion_tokens ?? 0;
    }

    return res.status(200).json(successResponse({
      insights: finalInsights.slice(0, 3),
      unansweredQuestions: finalQuestions.slice(0, 3),
      token_usage: {
        prompt_tokens: totalUsage.prompt_tokens,
        completion_tokens: totalUsage.completion_tokens,
        total_tokens: totalUsage.prompt_tokens + totalUsage.completion_tokens,
      },
    }));
  } catch (error) {
    console.error("[episode-breakdown] Error:", error);
    return res.status(500).json(errorResponse("episode_analyze_failed", "Couldn't analyze the episode. Please try again."));
  }
}
