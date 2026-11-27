import { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { WhyThisMattersConfig } from "@/interfaces/whyThisMatters";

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

/**
 * Admin endpoint for managing "Why This Matters" AI generation configuration
 * GET: Fetch current config (enabled status + prompt template)
 * PUT: Update config (toggle enabled, edit prompt)
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "PUT", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) {
    return res.status(401).json(errorResponse("Authentication failed"));
  }

  try {
    const supabase = createBackendSupabaseClient(req);
    const requesterProfileId = await getAllAuthUserProfileId(req, supabase);

    // Validate admin access
    const { data: requesterProfile, error: requesterProfileError } = await supabase
      .from("profiles")
      .select("email")
      .eq("id", requesterProfileId)
      .single();

    if (requesterProfileError) {
      console.error("[admin/why-this-matters/config] requester profile lookup failed", requesterProfileError);
      return res.status(500).json(
        errorResponse("requester_profile_lookup_failed", "Couldn't verify your account. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    if (req.method === "GET") {
      const { data, error } = await supabase
        .from("why_this_matters_config")
        .select("*")
        .single();

      if (error) {
        // If no config exists, return defaults
        if (error.code === "PGRST116") {
          return res.status(200).json(successResponse({
            enabled: false,
            prompt_template: DEFAULT_PROMPT_TEMPLATE,
          } as Partial<WhyThisMattersConfig>));
        }
        console.error("[admin/why-this-matters/config] why this matters config fetch failed", error);
        return res.status(500).json(errorResponse("why_this_matters_config_fetch_failed", "Couldn't load the settings. Please try again."));
      }

      return res.status(200).json(successResponse(data));
    }

    if (req.method === "PUT") {
      const { enabled, prompt_template } = req.body;

      // Check if config exists
      const { data: existing } = await supabase
        .from("why_this_matters_config")
        .select("*")
        .single();

      let result;
      if (existing) {
        // Update existing - only update fields that are provided
        const updateData: Record<string, boolean | string> = {};
        if (enabled !== undefined) updateData.enabled = enabled;
        if (prompt_template !== undefined) updateData.prompt_template = prompt_template;

        result = await supabase
          .from("why_this_matters_config")
          .update(updateData)
          .eq("id", existing.id)
          .select()
          .single();
      } else {
        // Insert new
        result = await supabase
          .from("why_this_matters_config")
          .insert({
            enabled: enabled ?? false,
            prompt_template: prompt_template ?? DEFAULT_PROMPT_TEMPLATE,
          })
          .select()
          .single();
      }

      if (result.error) {
        console.error("[admin/why-this-matters/config] why this matters config save failed", result.error);
        return res.status(500).json(errorResponse("why_this_matters_config_save_failed", "Couldn't save the settings. Please try again."));
      }

      return res.status(200).json(successResponse(result.data));
    }

    return res.status(405).json(errorResponse("Method not allowed"));
  } catch (error) {
    console.error("Error in why this matters config:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
