import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { isDLogosEmail, formatTwitterHandle } from "@/utils/utils";
import { ApiResponse } from "@/types/api";
import { z } from "zod";
import OpenAI from "openai";

// ============================================================================
// Admin API: Generate "Why This Matters" Content
// POST: Manually trigger AI generation for a nomination
// ============================================================================

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Set max duration for GPT-5 with web search
export const config = {
  maxDuration: 240, // 4 minutes
};

const BodySchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID"),
  x_handle: z.string().min(1, "Invalid x_handle"),
  force_regenerate: z.boolean().optional().default(false),
  // dry_run: generate fresh content without writing to podcast_nomination_metadata.
  // Used by the seed-nomination modal's review/edit flow — admin reviews the
  // returned text, edits, then commits via seed-nomination/why-this-matters
  // mode=apply. Implies force_regenerate (always generate fresh; never short-
  // circuit on existing content).
  dry_run: z.boolean().optional().default(false),
});

const DEFAULT_PROMPT_TEMPLATE = `You are a researcher explaining why a public figure appearing on a specific podcast matters RIGHT NOW.

GUEST: {{x_handle}} ({{nominee_name}})
PODCAST: {{podcast_name}}

TASK: Search the web for recent news about this person. Find out what makes them relevant today.

Write a compelling 4-5 sentence explanation of why THIS person on THIS podcast matters now.

Requirements:
- Pull from current events and recent news
- Make it urgent. Why should people care TODAY?
- Sound human, not corporate
- NO em dashes (use commas or periods instead)
- Be specific with facts and context
- Add a blank line between every 2 sentences for readability
- End with a call to action urging people to support this nomination

Return ONLY the text, no JSON wrapping.`;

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
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 requests per minute
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  // Verify admin access
  let adminEmail: string | undefined;
  try {
    const { supabaseUserId, email } = await getDeepAuthUserIds(req);

    if (email) {
      adminEmail = email;
    } else if (supabaseUserId) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("email")
        .eq("supabase_user_id", supabaseUserId)
        .single();
      adminEmail = profile?.email;
    }
  } catch (error) {
    console.error("[generate] Auth error:", error);
    return res.status(401).json(errorResponse("Authentication required"));
  }

  if (!adminEmail || !isDLogosEmail(adminEmail)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  // Validate request body
  const bodyResult = BodySchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res.status(400).json(errorResponse(`Invalid parameters: ${bodyResult.error.message}`));
  }

  const { podcast_id, x_handle, force_regenerate, dry_run } = bodyResult.data;
  const normalizedHandle = formatTwitterHandle(x_handle);
  if (!normalizedHandle) {
    return res.status(400).json(errorResponse("Invalid x_handle"));
  }

  try {
    // Check if content already exists. dry_run always generates fresh.
    if (!force_regenerate && !dry_run) {
      const { data: existingMetadata } = await supabase
        .from("podcast_nomination_metadata")
        .select("why_this_matters")
        .eq("podcast_id", podcast_id)
        .eq("x_handle", normalizedHandle)
        .single();

      if (existingMetadata?.why_this_matters) {
        return res.status(200).json(successResponse({
          podcast_id,
          x_handle: normalizedHandle,
          why_this_matters: existingMetadata.why_this_matters,
          generated: false,
          message: "Content already exists. Use force_regenerate=true to regenerate.",
        }));
      }
    }

    // Get config for prompt template
    const { data: config } = await supabase
      .from("why_this_matters_config")
      .select("enabled, prompt_template")
      .single();

    const promptTemplate = config?.prompt_template || DEFAULT_PROMPT_TEMPLATE;

    // Get podcast info
    const { data: podcast, error: podcastError } = await supabase
      .from("podcasts")
      .select("id, name, slug")
      .eq("id", podcast_id)
      .single();

    if (podcastError || !podcast) {
      return res.status(404).json(errorResponse("Podcast not found"));
    }

    // Get nominee profile
    const { data: profile } = await supabase
      .from("profiles")
      .select("first_name, last_name, x_handle, username")
      .eq("x_handle", normalizedHandle)
      .single();

    // Build nominee name
    let nomineeName = normalizedHandle;
    if (profile) {
      if (profile.first_name || profile.last_name) {
        nomineeName = `${profile.first_name || ""} ${profile.last_name || ""}`.trim();
      } else if (profile.username) {
        nomineeName = profile.username;
      }
    }

    // Build prompt with template variables
    const prompt = promptTemplate
      .replace(/\{\{x_handle\}\}/g, normalizedHandle)
      .replace(/\{\{nominee_name\}\}/g, nomineeName)
      .replace(/\{\{podcast_name\}\}/g, podcast.name);

    console.log(`[generate] Generating Why This Matters for ${normalizedHandle} on ${podcast.name}`);

    // Call GPT-5 with web search
    const response = await openai.responses.create({
      model: "gpt-5",
      reasoning: { effort: "low" },
      tools: [{ type: "web_search" }],
      tool_choice: "auto",
      input: prompt,
    });

    const content = response.output_text?.trim();

    if (!content) {
      return res.status(500).json(errorResponse("No content returned from OpenAI"));
    }

    console.log(`[generate] Generated content length: ${content.length}`);

    // dry_run skips the upsert — caller will commit via seed-nomination/why-this-matters mode=apply.
    if (dry_run) {
      return res.status(200).json(successResponse({
        podcast_id,
        x_handle: normalizedHandle,
        podcast_name: podcast.name,
        nominee_name: nomineeName,
        why_this_matters: content,
        generated: true,
        saved: false,
      }));
    }

    // Save to podcast_nomination_metadata
    const { error: saveError } = await supabase
      .from("podcast_nomination_metadata")
      .upsert(
        {
          podcast_id,
          x_handle: normalizedHandle,
          why_this_matters: content,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "podcast_id,x_handle",
        }
      );

    if (saveError) {
      console.error("[generate] Save error:", saveError);
      return res.status(500).json(errorResponse("why_this_matters_save_failed", "Couldn't save the content. Please try again."));
    }

    return res.status(200).json(successResponse({
      podcast_id,
      x_handle: normalizedHandle,
      podcast_name: podcast.name,
      nominee_name: nomineeName,
      why_this_matters: content,
      generated: true,
      saved: true,
    }));
  } catch (error) {
    console.error("[generate] Error:", error);
    return res.status(500).json(
      errorResponse("why_this_matters_generate_failed", "Couldn't generate the content. Please try again.")
    );
  }
}
