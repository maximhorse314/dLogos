// DEPRECATED (architecture v2, 2026-10-12): no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import { getDeepAuthUserProfileId } from "@/utils/authServer";
import { withApiSecurity } from "@/utils/apiSecurity";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Apply security for authenticated profile claim operations
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // Stricter for claim operations
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { method } = req;
  const supabase = createBackendSupabaseClient(req);
  
  if (method === "POST") {
    try {
      // Get authenticated user's profile ID
      const userProfileId = await getDeepAuthUserProfileId(req, supabase);
      
      const { profile_id } = req.body;
      
      if (!profile_id) {
        return res.status(400).json(
          errorResponse("Missing profile_id parameter")
        );
      }
      
      // Get my profile (the one that's claiming)
      const { data: myProfile, error: myProfileError } = await supabase
        .from("profiles")
        .select("id, x_handle")
        .eq("id", userProfileId)
        .single();
        
      if (myProfileError) {
        console.error("[profiles/claim] fetching user profile failed", myProfileError);
        return res.status(500).json(
          errorResponse("fetching_user_profile_failed", "Something went wrong while fetching user profile. Please try again.")
        );
      }
      
      if (!myProfile) {
        return res.status(404).json(
          errorResponse("Your profile not found")
        );
      }
      
      if (!myProfile.x_handle) {
        return res.status(400).json(
          errorResponse("You must link your Twitter account before claiming a profile")
        );
      }
      
      // Get profile to claim (must be a reserved profile row in the profiles table)
      const { data: profileToClaim, error: claimProfileError } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", profile_id)
        .eq("profile_type", "reserved")
        .maybeSingle();
        
      if (claimProfileError) {
        console.error("[profiles/claim] fetching profile to claim failed", claimProfileError);
        return res.status(500).json(
          errorResponse("fetching_profile_to_claim_failed", "Something went wrong while fetching profile to claim. Please try again.")
        );
      }
      
      if (!profileToClaim) {
        return res.status(404).json(
          errorResponse("Profile to claim not found")
        );
      }
      
      // Verify X handle matches
      if (
        !profileToClaim.x_handle || 
        profileToClaim.x_handle.toLowerCase() !== myProfile.x_handle.toLowerCase()
      ) {
        return res.status(403).json(
          errorResponse("Your X handle doesn't match the profile you're trying to claim")
        );
      }
      
      // Begin transaction to claim profile
      const { data: claimedProfile, error: claimError } = await supabase
        .from("profiles")
        .update({
          first_name: profileToClaim.first_name,
          last_name: profileToClaim.last_name,
          bio: profileToClaim.bio,
          // image_url: profileToClaim.image_url,
          research: profileToClaim.ai_research,
          is_public: true,
          profile_type: "user",
        })
        .eq("id", userProfileId)
        .select()
        .single();
        
      if (claimError) {
        console.error("[profiles/claim] claiming profile failed", claimError);
        return res.status(500).json(
          errorResponse("claiming_profile_failed", "Something went wrong while claiming profile. Please try again.")
        );
      }
      
      // All nominee-keyed content follows the person: reparent every row pointing
      // at the reserved row before deleting it (FK is ON DELETE RESTRICT).
      // RPC is service_role-only.
      const { error: reparentError } = await createBackendServiceRoleClient()
        .rpc("reparent_nominee_content", {
          p_from_profile_id: profile_id,
          p_to_profile_id: userProfileId,
        });
      if (reparentError) {
        console.error("[profiles/claim] reparenting nominee content failed", reparentError);
        return res.status(500).json(
          errorResponse("reparenting_nominee_content_failed", "Something went wrong while reparenting nominee content. Please try again.")
        );
      }

      // Delete the reserved profile row now that the user has claimed it
      const { error: deleteError } = await supabase
        .from("profiles")
        .delete()
        .eq("id", profile_id)
        .eq("profile_type", "reserved");
        
      if (deleteError) {
        console.error("Error deleting original profile:", deleteError);
        // Continue anyway as the main operation succeeded
      }
      
      return res.status(200).json(
        successResponse({
          message: "Profile claimed successfully",
          profile: claimedProfile
        })
      );
    } catch (error) {
      console.error("Error in claim profile API:", error);
      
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
