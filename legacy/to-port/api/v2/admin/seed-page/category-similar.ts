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
import { CATEGORY_LABELS } from "@/constants/categories";

export const config = { maxDuration: 240 };

const grok = new OpenAI({
  apiKey: process.env.GROK_API_KEY,
  baseURL: "https://api.x.ai/v1",
});

const BodySchema = z.object({
  podcast_id: z.string().uuid(),
  zeitgeist_context: z.string().optional().default(""),
  prompt_override: z.string().optional(),
  sections: z.array(
    z.enum(["categories", "description", "similar_pods", "social_links"])
  ).optional(),
});

const CATEGORY_VOCAB = CATEGORY_LABELS.join(", ");

const SOCIAL_PLATFORMS = [
  "Website", "X (Twitter)", "YouTube", "Apple Podcasts",
  "Spotify", "Substack", "RSS", "Instagram", "TikTok",
];

const ALL_SECTIONS = ["categories", "description", "similar_pods", "social_links"] as const;

const SECTION_CONFIGS: Record<string, { instruction: string; outputFormat: string }> = {
  categories: {
    instruction: "CATEGORIES: Pick 3-5 categories that best fit this podcast.",
    outputFormat: `"categories": ["tag1", "tag2", "tag3"]`,
  },
  description: {
    instruction: "DESCRIPTION: Write a compelling 2-3 sentence description capturing its essence and appeal. Be engaging, not generic.",
    outputFormat: `"description": "Compelling podcast description..."`,
  },
  similar_pods: {
    instruction: "SIMILAR PODCASTS: Pick the 3 most similar podcasts from the candidates. For each, write a 1-sentence explanation of why fans of this podcast would enjoy it.",
    outputFormat: `"similar_pods": [
    { "slug": "podcast-slug", "name": "Podcast Name", "description": "Why fans would enjoy this", "image_url": "image_url", "host": "Host Name" }
  ]`,
  },
  social_links: {
    instruction: `SOCIAL LINKS: Search the web for this podcast's official social media profiles and platform pages. Search for profiles on: ${SOCIAL_PLATFORMS.join(", ")}. Only include platforms where you find a real URL.`,
    outputFormat: `"social_links": [
    { "name": "Platform Name", "url": "https://..." }
  ]`,
  },
};

function buildInstructions(sections: string[]): string {
  const numbered = sections.map((s, i) => `${i + 1}. ${SECTION_CONFIGS[s].instruction}`).join("\n");
  return `You are a podcast analyst. Based on the podcast info and context:\n\n${numbered}`;
}

function buildOutputFormat(sections: string[]): string {
  const categoryPrefix = sections.includes("categories")
    ? `Use ONLY these category values: ${CATEGORY_VOCAB}\n\n`
    : "";
  const fields = sections.map((s) => SECTION_CONFIGS[s].outputFormat).join(",\n  ");
  return `${categoryPrefix}Return a JSON object with this exact structure:\n{\n  ${fields}\n}\n\nReturn ONLY valid JSON, no markdown or explanation.`;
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

  const { podcast_id, zeitgeist_context, prompt_override, sections: requestedSections } = bodyResult.data;
  const activeSections = requestedSections ?? [...ALL_SECTIONS];

  try {
    // Get podcast info
    const { data: podcast, error: podcastError } = await supabase
      .from("podcasts")
      .select("id, name, slug, description, categories, image_url, host")
      .eq("id", podcast_id)
      .single();

    if (podcastError || !podcast) {
      return res.status(404).json(errorResponse("Podcast not found"));
    }

    // Get candidate similar podcasts (exclude self, prefer overlapping categories)
    const podcastCategories = podcast.categories || [];
    let candidates: any[] | null = null;
    if (activeSections.includes("similar_pods")) {
      let candidatesQuery = supabase
        .from("podcasts")
        .select("id, name, slug, description, image_url, host, categories")
        .neq("id", podcast_id)
        .order("pi_popularity_score", { ascending: false })
        .limit(20);
      if (podcastCategories.length > 0) {
        candidatesQuery = candidatesQuery.overlaps("categories", podcastCategories);
      }
      const { data } = await candidatesQuery;
      candidates = data;

      // Fallback: if category filter returned nothing, try without filter
      if ((!candidates || candidates.length === 0) && podcastCategories.length > 0) {
        const { data: fallbackData } = await supabase
          .from("podcasts")
          .select("id, name, slug, description, image_url, host, categories")
          .neq("id", podcast_id)
          .order("pi_popularity_score", { ascending: false })
          .limit(20);
        candidates = fallbackData;
      }
    }

    const candidateList = (candidates || [])
      .map((c: any) => {
        const desc = (c.description || "").trim();
        const descSnippet = desc.length > 200 ? `${desc.slice(0, 200)}...` : desc || "No description";
        return `- ${c.name} (slug: ${c.slug}, host: ${c.host || "Unknown"}, categories: ${(c.categories || []).join(", ")}, description: ${descSnippet}, image: ${c.image_url || ""})`;
      })
      .join("\n");

    // Context block — injected by code, never editable via Airtable
    const contextBlock = `PODCAST INFO:
Name: ${podcast.name}
Description: ${podcast.description || "No description"}
Categories: ${(podcast.categories || []).join(", ") || "None"}
${zeitgeist_context ? `\nZEITGEIST CONTEXT:\n${zeitgeist_context}` : ""}
${candidateList ? `\nCANDIDATE PODCASTS:\n${candidateList}` : ""}`;

    // Load instructions — use dynamic builders based on active sections
    const airtablePrompt = await getPrompt("category_similar");
    const instructions = prompt_override || airtablePrompt || buildInstructions(activeSections);
    const outputFormat = buildOutputFormat(activeSections);
    const prompt = contextBlock + "\n\n" + instructions + "\n\n" + outputFormat;

    console.log(`[category-similar] Generating for ${podcast.name} (sections: ${activeSections.join(", ")})`);

    // Use responses API with web_search when social_links is requested (needs live search),
    // otherwise use chat.completions (faster, no tool overhead)
    const needsSearch = activeSections.includes("social_links");
    let rawContent: string | undefined;
    let usage: any;

    if (needsSearch) {
      const response = await grok.responses.create({
        model: "grok-4",
        input: prompt,
        tools: [{ type: "web_search" }],
      } as any);
      rawContent = response.output_text?.trim();
      usage = (response as any).usage;
    } else {
      const completion = await grok.chat.completions.create({
        model: "grok-4",
        messages: [{ role: "user", content: prompt }],
      });
      rawContent = completion.choices?.[0]?.message?.content?.trim();
      usage = completion.usage;
    }

    if (!rawContent) {
      return res.status(500).json(errorResponse("No content returned from Grok"));
    }

    // Parse JSON (strip markdown code fences if present)
    const jsonStr = rawContent.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
    const parsed = JSON.parse(jsonStr);

    // Hydrate similar_pods from DB candidates — don't trust LLM to reproduce slugs/images accurately.
    // The LLM often drops the dedup suffix (e.g. returns "tucker-carlson-show" for "tucker-carlson-show-cd0e8b6f").
    const stripSuffix = (slug: string) => slug.replace(/-(?:[0-9a-f]{8}|\d+)$/i, "");
    const podcastCandidates = candidates || [];
    const findCandidate = (llmSlug: string) => {
      const base = stripSuffix(llmSlug);
      return (
        podcastCandidates.find((c: any) => c.slug === llmSlug || stripSuffix(c.slug) === base) ?? null
      );
    };

    const hydratedSimilarPods = (parsed.similar_pods || [])
      .map((p: any) => {
        const canonical = findCandidate(p.slug);
        if (!canonical) return null; // LLM invented a slug not in candidates — drop it
        return {
          slug: canonical.slug,
          name: canonical.name,
          image_url: canonical.image_url || "",
          host: canonical.host || "",
          description: p.description || "",
        };
      })
      .filter(Boolean);

    const tokenUsage = needsSearch
      ? (usage ? {
          prompt_tokens: usage.input_tokens ?? usage.prompt_tokens ?? 0,
          completion_tokens: usage.output_tokens ?? usage.completion_tokens ?? 0,
          total_tokens: usage.total_tokens ?? ((usage.input_tokens ?? usage.prompt_tokens ?? 0) + (usage.output_tokens ?? usage.completion_tokens ?? 0)),
        } : null)
      : (usage ? {
          prompt_tokens: usage.prompt_tokens ?? 0,
          completion_tokens: usage.completion_tokens ?? 0,
          total_tokens: usage.total_tokens ?? ((usage.prompt_tokens ?? 0) + (usage.completion_tokens ?? 0)),
        } : null);

    return res.status(200).json(successResponse({
      categories: parsed.categories || [],
      description: parsed.description || "",
      similar_pods: hydratedSimilarPods,
      social_links: parsed.social_links || [],
      token_usage: tokenUsage,
    }));
  } catch (error) {
    console.error("[category-similar] Error:", error);
    return res.status(500).json(errorResponse("category_similar_generate_failed", "Couldn't generate categories. Please try again."));
  }
}
