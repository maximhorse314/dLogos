import {
  createBackendSupabaseClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
});

const UpdateMetadataSchema = z.object({
  description: z.string().optional(),
  sources: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        url: z.string().url(),
        source: z.string().optional(),
        index: z.number(),
      })
    )
    .optional(),
  media: z
    .array(
      z.object({
        id: z.string(),
        type: z.enum(["twitter", "reddit", "youtube", "tiktok", "instagram", "discord"]),
        url: z.string().url(),
        index: z.number(),
        title: z.string().optional(),
      })
    )
    .optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply security - require auth for this admin endpoint
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["PUT", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  // Verify admin access
  const user = await getBackendSupabaseUser(req);
  if (!user?.email || !isDLogosEmail(user.email)) {
    return res
      .status(403)
      .json(
        errorResponse(
          "Admin access required. Only @dlogos.xyz accounts can update campaign metadata."
        )
      );
  }

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { slug } = queryResult.data;

  // Verify campaign exists
  const { data: campaign, error: campaignError } = await supabase
    .from("campaigns")
    .select("id, slug")
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  if (campaignError || !campaign) {
    return res.status(404).json(errorResponse("Campaign not found"));
  }

  if (method === "PUT") {
    try {
      const bodyResult = UpdateMetadataSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(
            errorResponse(`Invalid request body: ${bodyResult.error.message}`)
          );
      }

      const { description, sources, media } = bodyResult.data;

      // Build update object
      const updateData: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (description !== undefined) {
        updateData.description = description;
      }

      if (sources !== undefined) {
        updateData.sources = sources;
      }

      if (media !== undefined) {
        updateData.media = media;
      }

      const { error: updateError } = await supabase
        .from("campaigns")
        .update(updateData)
        .eq("id", campaign.id);

      if (updateError) {
        console.error("Error updating campaign metadata:", updateError);
        return res
          .status(500)
          .json(
            errorResponse("update_metadata_failed", "Error updating metadata. Please try again.")
          );
      }

      return res.status(200).json(
        successResponse({
          id: campaign.id,
          slug: campaign.slug,
          message: "Campaign metadata updated successfully",
        })
      );
    } catch (error) {
      console.error("Metadata update error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
