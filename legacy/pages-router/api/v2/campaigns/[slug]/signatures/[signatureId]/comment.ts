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

const UpdateCommentSchema = z.object({
  comment: z.string().max(1000, "Comment must be 1000 characters or less"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply security for PUT and DELETE
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["PUT", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 20, windowMs: 60000 },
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

  // Verify signature belongs to this campaign and get ownership info
  const { data: signature, error: sigError } = await supabase
    .from("campaign_signatures")
    .select(
      `
      id,
      campaign_id,
      signer_id,
      email,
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

  if (method === "PUT") {
    try {
      const bodyResult = UpdateCommentSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(
            errorResponse(`Invalid request body: ${bodyResult.error.message}`)
          );
      }

      const { comment } = bodyResult.data;

      // Update signature comment
      const { error: updateError } = await supabase
        .from("campaign_signatures")
        .update({
          comment: comment.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", signatureId);

      if (updateError) {
        console.error("Error updating comment:", updateError);
        return res
          .status(500)
          .json(errorResponse("update_comment_failed", "Error updating comment. Please try again."));
      }

      return res.status(200).json(
        successResponse({
          message: "Comment updated successfully",
        })
      );
    } catch (error) {
      console.error("Comment update error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  if (method === "DELETE") {
    try {
      // Try to get authenticated user (optional)
      const user = await getBackendSupabaseUser(req).catch(() => null);

      // For authenticated users, verify ownership
      // For anonymous users, having the signatureId is proof of ownership
      if (user?.id) {
        const isOwner =
          signature.signer_id === user.id || signature.email === user.email;
        const isAdmin = isDLogosEmail(user.email || "");

        if (!isOwner && !isAdmin) {
          return res
            .status(403)
            .json(errorResponse("You can only delete your own comment"));
        }
      }
      // Anonymous users with signatureId can delete (signatureId is proof of ownership)

      // Clear comment (keep signature)
      const { error: updateError } = await supabase
        .from("campaign_signatures")
        .update({
          comment: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", signatureId);

      if (updateError) {
        console.error("Error clearing comment:", updateError);
        return res
          .status(500)
          .json(errorResponse("clear_comment_failed", "Error clearing comment. Please try again."));
      }

      return res.status(200).json(
        successResponse({
          deleted: true,
          message: "Comment deleted successfully",
        })
      );
    } catch (error) {
      console.error("Comment delete error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
