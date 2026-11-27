import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";

// interfaces
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { PetitionSignature } from "@/interfaces/petition";

// Query parameters validation
const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid petition slug"),
  signerId: z.string().uuid("Invalid signer ID format"),
});

// Body validation for PUT requests
const PutBodySchema = z.object({
  comment: z.string().optional(),
  display_name: z.string().optional(),
  amount: z.number().nonnegative("Amount must be zero or positive").optional(),
  signature_id: z.string().uuid("Invalid signature ID format").optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PetitionSignature | null>>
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
      allowedMethods: ["PUT", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  }

  const supabase = createBackendSupabaseClient(req);
  
  let petitionId;

  const queryResult = QuerySchema.safeParse(req.query);
  
  if (!queryResult.success) {
    return res.status(400).json(
      errorResponse(`Invalid petition slug or signer ID: ${queryResult.error.message}`)
    );
  }

  const { slug, signerId } = queryResult.data;

  // First, convert slug to ID
  const { data: petitionRef, error: slugError } = await supabase
    .from("petitions")
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  if (slugError || !petitionRef) {
    return res.status(404).json(
      errorResponse("Petition not found")
    );
  }

  petitionId = petitionRef.id;
  
  if (method === "GET") {
    try {
      const { data, error } = await supabase
        .from("petition_signatures")
        .select("*")
        .eq("petition_id", petitionId)
        .eq("signer_id", signerId)
        .maybeSingle();
      
      if (error) {
        console.error("[petitions/[slug]/signatures/[signerId]] Failed to check signature status", error);
        return res.status(500).json(
          errorResponse("check_signature_status_failed", "Failed to check signature status. Please try again.")
        );
      }
      
      return res.status(200).json(
        successResponse(data as PetitionSignature)
      );
    } catch (error) {
      console.error("Error checking signature status:", error);
      
      if ((error as Error).message?.includes("Dynamic auth")) {
        return res.status(401).json(
          errorResponse("unauthorized", "You need to sign in to do that.")
        );
      }
      
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "PUT") {
    try {
      // Check authentication and get user profile ID
      const authenticatedProfileId = await getAllAuthUserProfileId(req, supabase);
      
      // Verify that the user is trying to update their own signature
      if (authenticatedProfileId !== signerId) {
        return res.status(403).json(
          errorResponse("You can only update your own signature")
        );
      }

      // Validate request body
      const bodyValidation = PutBodySchema.safeParse(req.body);
      if (!bodyValidation.success) {
        return res.status(400).json(
          errorResponse(`Invalid request body: ${bodyValidation.error.message}`)
        );
      }
      
      const signatureData = bodyValidation.data;
      
      // Check if signature already exists - either by signature_id if provided, or by petition_id and signer_id
      let existingSignatureQuery = supabase
        .from("petition_signatures")
        .select("id");
        
      if (signatureData.signature_id) {
        // If specific signature ID is provided, use that
        existingSignatureQuery = existingSignatureQuery.eq("id", signatureData.signature_id);
      } else {
        // Otherwise look up by petition and signer
        existingSignatureQuery = existingSignatureQuery
          .eq("petition_id", petitionId)
          .eq("signer_id", signerId);
      }
      
      const { data: existingSignature, error: checkError } = await existingSignatureQuery.maybeSingle();
      
      if (checkError) {
        console.error("[petitions/[slug]/signatures/[signerId]] Failed to check signature status", checkError);
        return res.status(500).json(
          errorResponse("check_signature_status_failed", "Failed to check signature status. Please try again.")
        );
      }
      
      let result;
      
      if (existingSignature) {
        // Update existing signature
        const { data, error: updateError } = await supabase
          .from("petition_signatures")
          .update({
            comment: signatureData.comment,
            display_name: signatureData.display_name,
            amount: signatureData.amount,
            updated_at: new Date().toISOString()
          })
          .eq("id", existingSignature.id)
          .select()
          .single();
          
        if (updateError) {
          console.error("[petitions/[slug]/signatures/[signerId]] Failed to update signature", updateError);
          return res.status(500).json(
            errorResponse("update_signature_failed", "Failed to update signature. Please try again.")
          );
        }
        
        result = data;
      }
      
      return res.status(200).json(
        successResponse(result as PetitionSignature)
      );
      
    } catch (error) {
      console.error("Error managing signature:", error);
      
      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json(
          errorResponse("unauthorized", "You need to sign in to do that.")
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
