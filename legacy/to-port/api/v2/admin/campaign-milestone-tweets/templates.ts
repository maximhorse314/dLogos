import { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";

/**
 * Admin endpoint for managing campaign milestone tweet templates
 * GET: Fetch all templates
 * POST: Create new template
 * PUT: Update template
 * DELETE: Remove template
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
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
      console.error("[admin/campaign-milestone-tweets/templates] requester profile lookup failed", requesterProfileError);
      return res.status(500).json(
        errorResponse("requester_profile_lookup_failed", "Couldn't verify your account. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    if (req.method === "GET") {
      const { data, error } = await supabase
        .from("campaign_milestone_tweet_templates")
        .select("*")
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: true });

      if (error) {
        console.error("[admin/campaign-milestone-tweets/templates] templates fetch failed", error);
        return res.status(500).json(errorResponse("templates_fetch_failed", "Couldn't load templates. Please try again."));
      }

      return res.status(200).json(successResponse(data));
    }

    if (req.method === "POST") {
      const { name, template, is_default } = req.body;

      if (!name || !template) {
        return res.status(400).json(errorResponse("Name and template are required"));
      }

      // If setting as default, unset other defaults first
      if (is_default) {
        await supabase
          .from("campaign_milestone_tweet_templates")
          .update({ is_default: false })
          .eq("is_default", true);
      }

      const { data, error } = await supabase
        .from("campaign_milestone_tweet_templates")
        .insert({ name, template, is_default: is_default ?? false })
        .select()
        .single();

      if (error) {
        console.error("[admin/campaign-milestone-tweets/templates] template create failed", error);
        return res.status(500).json(errorResponse("template_create_failed", "Couldn't create the template. Please try again."));
      }

      return res.status(201).json(successResponse(data));
    }

    if (req.method === "PUT") {
      const { id, name, template, is_default, enabled } = req.body;

      if (!id) {
        return res.status(400).json(errorResponse("Template ID required"));
      }

      // If setting as default, unset other defaults first
      if (is_default) {
        await supabase
          .from("campaign_milestone_tweet_templates")
          .update({ is_default: false })
          .neq("id", id);
      }

      const updateData: Record<string, unknown> = {};
      if (name !== undefined) updateData.name = name;
      if (template !== undefined) updateData.template = template;
      if (is_default !== undefined) updateData.is_default = is_default;
      if (enabled !== undefined) updateData.enabled = enabled;

      const { data, error } = await supabase
        .from("campaign_milestone_tweet_templates")
        .update(updateData)
        .eq("id", id)
        .select()
        .single();

      if (error) {
        console.error("[admin/campaign-milestone-tweets/templates] template update failed", error);
        return res.status(500).json(errorResponse("template_update_failed", "Couldn't update the template. Please try again."));
      }

      return res.status(200).json(successResponse(data));
    }

    if (req.method === "DELETE") {
      const { id } = req.body;

      if (!id) {
        return res.status(400).json(errorResponse("Template ID required"));
      }

      // Check if this is the default template
      const { data: template } = await supabase
        .from("campaign_milestone_tweet_templates")
        .select("is_default")
        .eq("id", id)
        .single();

      const { error } = await supabase
        .from("campaign_milestone_tweet_templates")
        .delete()
        .eq("id", id);

      if (error) {
        console.error("[admin/campaign-milestone-tweets/templates] template delete failed", error);
        return res.status(500).json(errorResponse("template_delete_failed", "Couldn't delete the template. Please try again."));
      }

      // If we deleted the default, set another template as default
      if (template?.is_default) {
        const { data: remaining } = await supabase
          .from("campaign_milestone_tweet_templates")
          .select("id")
          .limit(1)
          .single();

        if (remaining) {
          await supabase
            .from("campaign_milestone_tweet_templates")
            .update({ is_default: true })
            .eq("id", remaining.id);
        }
      }

      return res.status(200).json(successResponse({ deleted: true }));
    }

    return res.status(405).json(errorResponse("Method not allowed"));
  } catch (error) {
    console.error("Error in campaign milestone tweet templates:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
