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
  signatureId: z.string().uuid("Invalid signature ID"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply security for DELETE
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["DELETE", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { slug, signatureId } = queryResult.data;

  if (method === "DELETE") {
    try {
      // Get authenticated user
      const user = await getBackendSupabaseUser(req);
      if (!user?.id || !user?.email) {
        return res.status(401).json(errorResponse("Authentication required"));
      }

      // Fetch signature to verify ownership and campaign
      const { data: signature, error: sigError } = await supabase
        .from("campaign_signatures")
        .select(
          `
          id,
          signer_id,
          email,
          campaign_id,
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

      // Verify signature belongs to this campaign
      const campaign = signature.campaigns as unknown as { slug: string } | null;
      if (!campaign || campaign.slug !== slug) {
        return res
          .status(404)
          .json(errorResponse("Signature not found for this campaign"));
      }

      // Check ownership: signer_id matches OR email matches
      const isOwner =
        signature.signer_id === user.id || signature.email === user.email;
      const isAdmin = isDLogosEmail(user.email);

      if (!isOwner && !isAdmin) {
        return res
          .status(403)
          .json(errorResponse("You can only delete your own content"));
      }

      // Delete signature (associated videos will cascade via FK)
      const { error: deleteError } = await supabase
        .from("campaign_signatures")
        .delete()
        .eq("id", signatureId);

      if (deleteError) {
        console.error("Error deleting signature:", deleteError);
        return res
          .status(500)
          .json(errorResponse("delete_signature_failed", "Error deleting signature. Please try again."));
      }

      return res.status(200).json(
        successResponse({
          deleted: true,
          message: "Signature deleted successfully",
        })
      );
    } catch (error) {
      console.error("Signature delete error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
