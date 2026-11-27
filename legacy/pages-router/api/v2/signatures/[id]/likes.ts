import { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { SignatureLikeQuerySchema } from "@/schemas/signature";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { getDeepAuthUserProfileId } from "@/utils/authServer";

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
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  } else {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "DELETE", "OPTIONS"],
      rateLimit: { maxRequests: 60, windowMs: 60000 }, // Allow frequent like/unlike
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  }
  
  const supabase = createBackendSupabaseClient(req);
  
  // Validate query parameters
  let signatureId;
  let profileId;
  try {
    const result = SignatureLikeQuerySchema.parse(req.query);
    signatureId = result.id;
    profileId = result.profile_id;
  } catch (validationError) {
    return res.status(400).json(
      errorResponse(`Invalid parameters: ${(validationError as Error).message}`)
    );
  }

  if (method === "GET") {
    try {
      // Verify signature exists
      const { data: signature, error: signatureError } = await supabase
        .from("petition_signatures")
        .select("id")
        .eq("id", signatureId)
        .single();
      
      if (signatureError) {
        return res.status(404).json(
          errorResponse("Signature not found")
        );
      }
      
      // Count total likes
      const { count, error: countError } = await supabase
        .from("signature_likes")
        .select("*", { count: "exact", head: true })
        .eq("signature_id", signatureId);
      
      if (countError) {
        console.error("[signatures/[id]/likes] count likes failed", countError);
        return res.status(500).json(
          errorResponse("count_likes_failed", "Couldn't count likes. Please try again.")
        );
      }
      
      let response: any = {
        total_likes: count || 0
      };
      
      // Check if a specific profile has liked the signature
      if (profileId) {
        const { data: userLike, error: userLikeError } = await supabase
          .from("signature_likes")
          .select("id")
          .eq("signature_id", signatureId)
          .eq("profile_id", profileId)
          .maybeSingle();
        
        if (userLikeError) {
          console.error("[signatures/[id]/likes] check user like status failed", userLikeError);
          return res.status(500).json(
            errorResponse("check_user_like_status_failed", "Couldn't check user like status. Please try again.")
          );
        }
        
        response.has_liked = !!userLike;
      }
      
      return res.status(200).json(
        successResponse(response)
      );
    } catch (error) {
      console.error("Error retrieving signature likes:", error);
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "POST") {
    try {
      // Check authentication and get user profile ID
      const userProfileId = await getDeepAuthUserProfileId(req, supabase);
      
      // Verify signature exists
      const { data: signature, error: signatureError } = await supabase
        .from("petition_signatures")
        .select("id")
        .eq("id", signatureId)
        .single();
      
      if (signatureError) {
        return res.status(404).json(
          errorResponse("Signature not found")
        );
      }
      
      // Check if user has already liked this signature
      const { data: existingLike, error: existingLikeError } = await supabase
        .from("signature_likes")
        .select("id")
        .eq("signature_id", signatureId)
        .eq("profile_id", userProfileId)
        .maybeSingle();
      
      if (existingLikeError) {
        console.error("[signatures/[id]/likes] check existing like failed", existingLikeError);
        return res.status(500).json(
          errorResponse("check_existing_like_failed", "Couldn't check existing like. Please try again.")
        );
      }
      
      if (existingLike) {
        return res.status(409).json(
          errorResponse("You have already liked this signature")
        );
      }
      
      // Create new like
      const { data: newLike, error: insertError } = await supabase
        .from("signature_likes")
        .insert({
          signature_id: signatureId,
          profile_id: userProfileId
        })
        .select()
        .single();
      
      if (insertError) {
        console.error("[signatures/[id]/likes] add like failed", insertError);
        return res.status(500).json(
          errorResponse("add_like_failed", "Couldn't add like. Please try again.")
        );
      }
      
      return res.status(201).json(
        successResponse({
          like_id: newLike.id
        })
      );
    } catch (error) {
      console.error("Error adding signature like:", error);
      
      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json(
          errorResponse("unauthorized", "Please sign in to continue.")
        );
      }
      
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "DELETE") {
    try {
      // Check authentication and get user profile ID
      const userProfileId = await getDeepAuthUserProfileId(req, supabase);
      
      // Verify signature exists
      const { data: signature, error: signatureError } = await supabase
        .from("petition_signatures")
        .select("id")
        .eq("id", signatureId)
        .single();
      
      if (signatureError) {
        return res.status(404).json(
          errorResponse("Signature not found")
        );
      }
      
      // Find and delete the like
      const { data: existingLike, error: existingLikeError } = await supabase
        .from("signature_likes")
        .select("id")
        .eq("signature_id", signatureId)
        .eq("profile_id", userProfileId)
        .maybeSingle();
      
      if (existingLikeError) {
        console.error("[signatures/[id]/likes] remove: check existing like failed", existingLikeError);
        return res.status(500).json(
          errorResponse("check_existing_like_remove_failed", "Couldn't check existing like. Please try again.")
        );
      }
      
      if (!existingLike) {
        return res.status(404).json(
          errorResponse("Like not found")
        );
      }
      
      const { error: deleteError } = await supabase
        .from("signature_likes")
        .delete()
        .eq("id", existingLike.id);
      
      if (deleteError) {
        console.error("[signatures/[id]/likes] remove like failed", deleteError);
        return res.status(500).json(
          errorResponse("remove_like_failed", "Couldn't remove like. Please try again.")
        );
      }
      
      return res.status(200).json(
        successResponse({})
      );
    } catch (error) {
      console.error("Error removing signature like:", error);
      
      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json(
          errorResponse("unauthorized", "Please sign in to continue.")
        );
      }
      
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else {
    return res.status(405).json(
      errorResponse(`Method ${method} Not Allowed`)
    );
  }
}
