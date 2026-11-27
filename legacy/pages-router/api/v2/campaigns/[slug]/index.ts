import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import type { CampaignWithCounts } from "@/interfaces/campaign";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Only allow GET for public campaign data
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid campaign slug: ${queryResult.error.message}`));
  }

  const { slug } = queryResult.data;

  if (method === "GET") {
    try {
      // Use RPC function to get campaign with counts
      const { data, error } = await supabase.rpc("get_campaign_with_counts", {
        p_slug: slug,
      });

      if (error) {
        console.error("Error fetching campaign:", error);
        return res
          .status(500)
          .json(errorResponse("fetch_campaign_failed", "Error fetching campaign. Please try again."));
      }

      if (!data || data.length === 0) {
        return res.status(404).json(errorResponse("Campaign not found"));
      }

      const campaign = data[0] as CampaignWithCounts;

      return res.status(200).json(
        successResponse({
          campaign,
        })
      );
    } catch (error) {
      console.error("Campaign API error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
