import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import type { CampaignCatalyst } from "@/interfaces/campaign";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
});

const CreateCatalystSchema = z.object({
  name: z.string().min(1, "Name is required").max(200),
  image_url: z.string().url().optional().nullable(),
  social_url: z.string().url().optional().nullable(),
  descriptor: z.string().max(100).optional().nullable(),
  display_order: z.number().int().min(0).optional().default(0),
});

const UpdateCatalystSchema = z.object({
  id: z.string().uuid("Invalid catalyst ID"),
  name: z.string().min(1).max(200).optional(),
  image_url: z.string().url().optional().nullable(),
  social_url: z.string().url().optional().nullable(),
  descriptor: z.string().max(100).optional().nullable(),
  display_order: z.number().int().min(0).optional(),
});

const DeleteSchema = z.object({
  id: z.string().uuid("Invalid catalyst ID"),
});

const ReorderSchema = z.object({
  catalysts: z.array(z.object({
    id: z.string().uuid(),
    display_order: z.number().int().min(0),
  })),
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
      allowedMethods: ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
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

  // GET: Fetch all catalysts for campaign (public)
  if (method === "GET") {
    try {
      const { data: catalysts, error } = await supabase
        .from("campaign_catalysts")
        .select("*")
        .eq("campaign_id", campaignId)
        .order("display_order", { ascending: true });

      if (error) {
        console.error("Error fetching catalysts:", error);
        return res.status(500).json(errorResponse("Failed to fetch catalysts"));
      }

      return res.status(200).json(successResponse({ catalysts: catalysts || [] }));
    } catch (error) {
      console.error("Catalysts GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // Use service role client for write operations (admin check done on frontend)
  const adminSupabase = createBackendServiceRoleClient();

  // POST: Create new catalyst (admin only)
  if (method === "POST") {
    try {
      const bodyResult = CreateCatalystSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request: ${bodyResult.error.message}`));
      }

      const { name, image_url, social_url, descriptor, display_order } = bodyResult.data;

      const { data: catalyst, error } = await adminSupabase
        .from("campaign_catalysts")
        .insert({
          campaign_id: campaignId,
          name,
          image_url: image_url || null,
          social_url: social_url || null,
          descriptor: descriptor || null,
          display_order,
        })
        .select()
        .single();

      if (error) {
        console.error("Error creating catalyst:", error);
        return res.status(500).json(errorResponse("Failed to create catalyst"));
      }

      return res.status(201).json(successResponse({ catalyst }));
    } catch (error) {
      console.error("Catalysts POST error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // PUT: Update existing catalyst (admin only)
  if (method === "PUT") {
    try {
      const bodyResult = UpdateCatalystSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request: ${bodyResult.error.message}`));
      }

      const { id, name, image_url, social_url, descriptor, display_order } = bodyResult.data;

      const updateData: Partial<CampaignCatalyst> = { updated_at: new Date().toISOString() };
      if (name !== undefined) updateData.name = name;
      if (image_url !== undefined) updateData.image_url = image_url || undefined;
      if (social_url !== undefined) updateData.social_url = social_url || undefined;
      if (descriptor !== undefined) updateData.descriptor = descriptor || undefined;
      if (display_order !== undefined) updateData.display_order = display_order;

      const { data: catalyst, error } = await adminSupabase
        .from("campaign_catalysts")
        .update(updateData)
        .eq("id", id)
        .eq("campaign_id", campaignId)
        .select()
        .single();

      if (error) {
        console.error("Error updating catalyst:", error);
        return res.status(500).json(errorResponse("Failed to update catalyst"));
      }

      return res.status(200).json(successResponse({ catalyst }));
    } catch (error) {
      console.error("Catalysts PUT error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // PATCH: Reorder catalysts (admin only)
  if (method === "PATCH") {
    try {
      const bodyResult = ReorderSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request: ${bodyResult.error.message}`));
      }

      const { catalysts } = bodyResult.data;

      // Update each catalyst's display_order
      for (const item of catalysts) {
        const { error } = await adminSupabase
          .from("campaign_catalysts")
          .update({ display_order: item.display_order, updated_at: new Date().toISOString() })
          .eq("id", item.id)
          .eq("campaign_id", campaignId);

        if (error) {
          console.error("Error reordering catalyst:", error);
          return res.status(500).json(errorResponse("Failed to reorder catalysts"));
        }
      }

      return res.status(200).json(successResponse({ reordered: true }));
    } catch (error) {
      console.error("Catalysts PATCH error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // DELETE: Delete catalyst (admin only)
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
        .from("campaign_catalysts")
        .delete()
        .eq("id", id)
        .eq("campaign_id", campaignId);

      if (error) {
        console.error("Error deleting catalyst:", error);
        return res.status(500).json(errorResponse("Failed to delete catalyst"));
      }

      return res.status(200).json(successResponse({ deleted: true }));
    } catch (error) {
      console.error("Catalysts DELETE error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
