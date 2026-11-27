import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import type { CampaignUpdate } from "@/interfaces/campaign";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
});

const CreateUpdateSchema = z.object({
  display_name: z.string().min(1).max(100).default("Team dLogos"),
  content: z.string().min(1, "Content is required").max(10000),
});

const UpdateUpdateSchema = z.object({
  id: z.string().uuid("Invalid update ID"),
  display_name: z.string().min(1).max(100).optional(),
  content: z.string().min(1).max(10000).optional(),
});

const DeleteSchema = z.object({
  id: z.string().uuid("Invalid update ID"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply different security based on method
  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  } else {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "PUT", "DELETE", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  }

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid campaign slug: ${queryResult.error.message}`));
  }

  const { slug } = queryResult.data;

  // Get campaign ID from slug
  const { data: campaign, error: campaignError } = await supabase
    .from("campaigns")
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  if (campaignError || !campaign) {
    return res.status(404).json(errorResponse("Campaign not found"));
  }

  const campaignId = campaign.id;

  // GET: Fetch all updates for campaign (public)
  if (method === "GET") {
    try {
      const { data: updates, error } = await supabase
        .from("campaign_updates")
        .select("*")
        .eq("campaign_id", campaignId)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Error fetching updates:", error);
        return res.status(500).json(errorResponse("Failed to fetch updates"));
      }

      return res.status(200).json(successResponse({ updates: updates || [] }));
    } catch (error) {
      console.error("Updates GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // Use service role client for write operations (admin check done on frontend)
  const adminSupabase = createBackendServiceRoleClient();

  // POST: Create new update (admin only)
  if (method === "POST") {
    try {
      const bodyResult = CreateUpdateSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request: ${bodyResult.error.message}`));
      }

      const { display_name, content } = bodyResult.data;

      const { data: update, error } = await adminSupabase
        .from("campaign_updates")
        .insert({
          campaign_id: campaignId,
          display_name,
          content,
        })
        .select()
        .single();

      if (error) {
        console.error("Error creating update:", error);
        return res.status(500).json(errorResponse("Failed to create update"));
      }

      return res.status(201).json(successResponse({ update }));
    } catch (error) {
      console.error("Updates POST error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // PUT: Update existing update (admin only)
  if (method === "PUT") {
    try {
      const bodyResult = UpdateUpdateSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request: ${bodyResult.error.message}`));
      }

      const { id, display_name, content } = bodyResult.data;

      const updateData: Partial<CampaignUpdate> = { updated_at: new Date().toISOString() };
      if (display_name) updateData.display_name = display_name;
      if (content) updateData.content = content;

      const { data: update, error } = await adminSupabase
        .from("campaign_updates")
        .update(updateData)
        .eq("id", id)
        .eq("campaign_id", campaignId)
        .select()
        .single();

      if (error) {
        console.error("Error updating update:", error);
        return res.status(500).json(errorResponse("Failed to update"));
      }

      return res.status(200).json(successResponse({ update }));
    } catch (error) {
      console.error("Updates PUT error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // DELETE: Delete update (admin only)
  if (method === "DELETE") {
    try {
      const bodyResult = DeleteSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request: ${bodyResult.error.message}`));
      }

      const { id } = bodyResult.data;

      const { error } = await adminSupabase
        .from("campaign_updates")
        .delete()
        .eq("id", id)
        .eq("campaign_id", campaignId);

      if (error) {
        console.error("Error deleting update:", error);
        return res.status(500).json(errorResponse("Failed to delete update"));
      }

      return res.status(200).json(successResponse({ deleted: true }));
    } catch (error) {
      console.error("Updates DELETE error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
