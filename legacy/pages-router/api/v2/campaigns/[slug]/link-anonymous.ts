import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
});

const LinkAnonymousSchema = z.object({
  anonymous_id: z.string().uuid("Invalid anonymous ID"),
  signature_id: z.string().uuid("Invalid signature ID"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Only allow POST
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  if (method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { slug } = queryResult.data;

  // Validate body
  const bodyResult = LinkAnonymousSchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
  }

  const { anonymous_id, signature_id } = bodyResult.data;

  try {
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

    // Verify the signature exists and belongs to this campaign
    const { data: signature, error: signatureError } = await supabase
      .from("campaign_signatures")
      .select("id, campaign_id")
      .eq("id", signature_id)
      .single();

    if (signatureError || !signature) {
      return res.status(400).json(errorResponse("Invalid signature ID"));
    }

    if (signature.campaign_id !== campaign.id) {
      return res
        .status(400)
        .json(errorResponse("Signature does not belong to this campaign"));
    }

    // Call the RPC function to link anonymous nominations/votes to the signature
    const { error: linkError } = await supabase.rpc(
      "link_anonymous_nominations_to_signature",
      {
        p_anonymous_id: anonymous_id,
        p_signature_id: signature_id,
        p_campaign_id: campaign.id,
      }
    );

    if (linkError) {
      console.error("Error linking anonymous nominations:", linkError);
      return res
        .status(500)
        .json(errorResponse("link_nominations_failed", "Error linking nominations. Please try again."));
    }

    return res.status(200).json(
      successResponse({
        linked: true,
        message: "Anonymous nominations linked to signature",
      })
    );
  } catch (error) {
    console.error("Link anonymous error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
