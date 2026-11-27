import { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { getDeepAuthUserProfileId } from "@/utils/authServer";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Apply high security for admin signature feature operations
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { method } = req;
  const { id } = req.query;
  
  const supabase = createBackendSupabaseClient(req);
  
  try {
    // Get authenticated user's profile ID
    const userProfileId = await getDeepAuthUserProfileId(req, supabase);
    
    // Verify signature exists and get associated petition information
    const { data: signature, error: signatureError } = await supabase
      .from("petition_signatures")
      .select("id, is_featured, petition_id")
      .eq("id", id)
      .single();
      
    if (signatureError) {
      return res.status(404).json(
        errorResponse("Signature not found")
      );
    }

    // Get petition to check creator
    const { data: petition, error: petitionError } = await supabase
      .from("petitions")
      .select("creator_id")
      .eq("id", signature.petition_id)
      .single();
    
    if (petitionError) {
      return res.status(404).json(
        errorResponse("Petition not found")
      );
    }
    
    // Check if user is the creator of the petition
    if (petition.creator_id !== userProfileId) {
      return res.status(403).json(
        errorResponse("Only the petition creator can feature signatures")
      );
    }
    
    if (signature.is_featured) {
      return res.status(409).json(
        errorResponse("Signature is already featured")
      );
    }
    
    // Check if the petition already has 6 featured signatures
    const { count, error: countError } = await supabase
      .from("petition_signatures")
      .select("*", { count: "exact", head: true })
      .eq("petition_id", signature.petition_id)
      .eq("is_featured", true);
    
    if (countError) {
      console.error("[signatures/[id]/feature] count featured signatures failed", countError);
      return res.status(500).json(
        errorResponse("count_featured_signatures_failed", "Couldn't count featured signatures. Please try again.")
      );
    }
    
    if (count !== null && count >= 6) {
      return res.status(400).json(
        errorResponse("This petition already has the maximum number of featured signatures (6)")
      );
    }
    
    // Update the signature to be featured
    const { data: updatedSignature, error: updateError } = await supabase
      .from("petition_signatures")
      .update({ is_featured: true })
      .eq("id", id)
      .select()
      .single();
    
    if (updateError) {
      console.error("[signatures/[id]/feature] feature signature failed", updateError);
      return res.status(500).json(
        errorResponse("feature_signature_failed", "Couldn't feature signature. Please try again.")
      );
    }
    
    return res.status(200).json(
      successResponse({
        id: updatedSignature.id,
        is_featured: updatedSignature.is_featured
      })
    );
    
  } catch (error) {
    console.error("Error featuring signature:", error);
    
    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(
        errorResponse("unauthorized", "Please sign in to continue.")
      );
    }
    
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
