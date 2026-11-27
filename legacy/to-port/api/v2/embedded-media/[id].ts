import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { getBackendSupabaseUser, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { UpdatePodcastEmbeddedMediaSchema, PodcastEmbeddedMediaParamsSchema } from "@/schemas/podcast";
import { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { isDLogosEmail } from "@/utils/utils";
import jwt from "jsonwebtoken";

// Helper to check admin status, handling custom JWT tokens
async function checkAdminAccess(req: NextApiRequest): Promise<{ isAdmin: boolean; email: string | null }> {
  // Try standard Supabase auth first
  try {
    const supabaseUser = await getBackendSupabaseUser(req);
    if (supabaseUser?.email && isDLogosEmail(supabaseUser.email)) {
      return { isAdmin: true, email: supabaseUser.email };
    }
  } catch {
    // Continue to fallback
  }

  // Fallback: extract email from custom JWT token (email-based auth)
  const authHeader = req.headers.authorization;
  if (authHeader) {
    try {
      const token = authHeader.startsWith("Bearer ") ? authHeader.substring(7) : authHeader;
      const decoded = jwt.verify(token, process.env.SUPABASE_JWT_SECRET!) as { email?: string };
      if (decoded.email && isDLogosEmail(decoded.email)) {
        return { isAdmin: true, email: decoded.email };
      }
    } catch {
      // Token verification failed
    }
  }

  return { isAdmin: false, email: null };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PodcastEmbeddedMedia | null>>
) {
  const { method } = req;

  // Admin only endpoint
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["PUT", "DELETE", "OPTIONS"],
    requireAuth: true,
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { isAdmin } = await checkAdminAccess(req);

  if (!isAdmin) {
    return res.status(403).json(
      errorResponse("Admin access required")
    );
  }

  // Use service role client for admin write operations to bypass RLS
  const adminSupabase = createBackendServiceRoleClient();

  // Validate path parameters
  const paramsValidation = PodcastEmbeddedMediaParamsSchema.safeParse(req.query);
  if (!paramsValidation.success) {
    return res.status(400).json(
      errorResponse(`Invalid parameters: ${paramsValidation.error.issues.map(issue => issue.message).join(", ")}`)
    );
  }

  const { id } = paramsValidation.data;

  if (method === "PUT") {
    try {
      const bodyValidation = UpdatePodcastEmbeddedMediaSchema.safeParse(req.body);
      if (!bodyValidation.success) {
        return res.status(400).json(
          errorResponse(`Invalid request body: ${bodyValidation.error.issues.map(issue => issue.message).join(", ")}`)
        );
      }

      const { status, asset_url, description, order, show_on_podcast, show_on_speaker, show_on_nomination, asset_type } = bodyValidation.data;

      // Verify media exists
      const { data: existingMedia, error: existingError } = await adminSupabase
        .from("podcast_embedded_media")
        .select("*")
        .eq("id", id)
        .single();

      if (existingError || !existingMedia) {
        return res.status(404).json(
          errorResponse("Media not found")
        );
      }

      const updateData: any = {};
      if (status !== undefined) {
        updateData.status = status;
        // If approving, set approved_at
        if (status === "approved") {
          updateData.approved_at = new Date().toISOString();
        }
      }
      if (asset_url !== undefined) {
        // Check for duplicates if asset_url is being changed
        // Must check against existing media with same podcast_id, x_handle, and asset_url (excluding current item)
        if (asset_url !== existingMedia.asset_url) {
          const duplicateQuery = adminSupabase
            .from("podcast_embedded_media")
            .select("id")
            .eq("asset_url", asset_url)
            .neq("id", id); // Exclude current item
          
          // Match on podcast_id if it exists in the current media
          if (existingMedia.podcast_id) {
            duplicateQuery.eq("podcast_id", existingMedia.podcast_id);
          } else {
            duplicateQuery.is("podcast_id", null);
          }
          
          // Match on x_handle if it exists in the current media
          if (existingMedia.x_handle) {
            duplicateQuery.eq("x_handle", existingMedia.x_handle);
          } else {
            duplicateQuery.is("x_handle", null);
          }
          
          const { data: duplicateMedia, error: duplicateError } = await duplicateQuery;
          
          if (duplicateError) {
            console.error("Error checking for duplicates:", duplicateError);
            return res.status(500).json(
              errorResponse("Failed to validate media asset")
            );
          }
          
          if (duplicateMedia && duplicateMedia.length > 0) {
            return res.status(400).json(
              errorResponse("This media asset has already been added for this podcast/speaker combination")
            );
          }
        }
        
        updateData.asset_url = asset_url;
      }
      if (description !== undefined) {
        updateData.description = description;
      }
      if (order !== undefined) {
        updateData.order = order;
      }
      if (show_on_podcast !== undefined) {
        updateData.show_on_podcast = show_on_podcast;
      }
      if (show_on_speaker !== undefined) {
        updateData.show_on_speaker = show_on_speaker;
      }
      if (show_on_nomination !== undefined) {
        updateData.show_on_nomination = show_on_nomination;
      }
      if (asset_type !== undefined) {
        updateData.asset_type = asset_type;
      }

      const { data: media, error: mediaError } = await adminSupabase
        .from("podcast_embedded_media")
        .update(updateData)
        .eq("id", id)
        .select()
        .single();

      if (mediaError) {
        console.error("Error updating media:", mediaError);
        return res.status(500).json(
          errorResponse("update_media_failed", "Couldn't update media. Please try again.")
        );
      }

      return res.status(200).json(successResponse(media));
    } catch (error) {
      console.error("Error in embedded-media PUT handler:", error);
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  }

  if (method === "DELETE") {
    try {
      // Verify media exists
      const { data: existingMedia, error: existingError } = await adminSupabase
        .from("podcast_embedded_media")
        .select("id")
        .eq("id", id)
        .single();

      if (existingError || !existingMedia) {
        return res.status(404).json(
          errorResponse("Media not found")
        );
      }

      const { error: deleteError } = await adminSupabase
        .from("podcast_embedded_media")
        .delete()
        .eq("id", id);

      if (deleteError) {
        console.error("Error deleting media:", deleteError);
        return res.status(500).json(
          errorResponse("delete_media_failed", "Couldn't delete media. Please try again.")
        );
      }

      return res.status(200).json(successResponse(null));
    } catch (error) {
      console.error("Error in embedded-media DELETE handler:", error);
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}

