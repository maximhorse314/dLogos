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
  signatureId: z.string().uuid("Invalid signature ID"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply security - require auth for this admin endpoint
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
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
      .json(errorResponse("Admin access required. Only @dlogos.xyz accounts can feature signatures."));
  }

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { slug, signatureId } = queryResult.data;

  // Verify signature belongs to this campaign
  const { data: signature, error: sigError } = await supabase
    .from("campaign_signatures")
    .select(
      `
      id,
      campaign_id,
      is_featured,
      campaigns!campaign_id (
        slug
      )
    `
    )
    .eq("id", signatureId)
    .single();

  if (sigError || !signature) {
    return res.status(404).json(errorResponse("Signature not found"));
  }

  // Supabase returns the relation as an object when using .single()
  const campaign = signature.campaigns as unknown as { slug: string } | null;
  if (!campaign || campaign.slug !== slug) {
    return res
      .status(404)
      .json(errorResponse("Signature not found for this campaign"));
  }

  if (method === "POST") {
    try {
      // Toggle featured status
      const newFeaturedStatus = !signature.is_featured;

      const { error: updateError } = await supabase
        .from("campaign_signatures")
        .update({
          is_featured: newFeaturedStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", signatureId);

      if (updateError) {
        console.error("Error updating featured status:", updateError);
        return res
          .status(500)
          .json(errorResponse("update_featured_status_failed", "Error updating featured status. Please try again."));
      }

      return res.status(200).json(
        successResponse({
          id: signatureId,
          is_featured: newFeaturedStatus,
          message: newFeaturedStatus
            ? "Signature featured successfully"
            : "Signature unfeatured successfully",
        })
      );
    } catch (error) {
      console.error("Feature toggle error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
