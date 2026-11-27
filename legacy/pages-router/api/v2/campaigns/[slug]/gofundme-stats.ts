// DEPRECATED (architecture v2, 2026-10-12): legacy campaign surface, no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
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

const BodySchema = z.object({
  amountRaised: z.number().int().min(0, "Amount must be non-negative"),
  donorCount: z.number().int().min(0, "Donor count must be non-negative"),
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
      .json(errorResponse("Admin access required. Only @dlogos.xyz accounts can update GoFundMe stats."));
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
    .select("id, slug, gofundme_amount_raised, gofundme_donor_count")
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  if (campaignError || !campaign) {
    return res.status(404).json(errorResponse("Campaign not found"));
  }

  if (method === "POST") {
    const bodyResult = BodySchema.safeParse(req.body);
    if (!bodyResult.success) {
      return res
        .status(400)
        .json(errorResponse(`Invalid body: ${bodyResult.error.message}`));
    }

    const { amountRaised, donorCount } = bodyResult.data;

    try {
      const { error: updateError } = await supabase
        .from("campaigns")
        .update({
          gofundme_amount_raised: amountRaised,
          gofundme_donor_count: donorCount,
          updated_at: new Date().toISOString(),
        })
        .eq("id", campaign.id);

      if (updateError) {
        console.error("Error updating GoFundMe stats:", updateError);
        return res
          .status(500)
          .json(errorResponse("update_stats_failed", "Error updating stats. Please try again."));
      }

      return res.status(200).json(
        successResponse({
          slug,
          gofundme_amount_raised: amountRaised,
          gofundme_donor_count: donorCount,
          message: "GoFundMe stats updated successfully",
        })
      );
    } catch (error) {
      console.error("GoFundMe stats update error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
