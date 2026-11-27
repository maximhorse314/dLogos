import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";

// interfaces
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";

import { SignatureSchema, SignaturePaginationSchema } from "@/schemas/signature";
import { PetitionSignature, Profile } from "@/interfaces/petition";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { getAllAuthUserProfileId } from "@/utils/authServer";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid petition slug")
});

// Extended signature schema to include referral code
const ExtendedSignatureSchema = SignatureSchema.extend({
  referral_code: z.string().optional(),
});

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
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 30, windowMs: 60000 }, // Allow frequent signing
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  }

  const supabase = createBackendSupabaseClient(req);
  
  const queryResult = QuerySchema.safeParse(req.query);

  if (!queryResult.success) {
    return res.status(400).json(
      errorResponse(`Invalid petition slug: ${queryResult.error.message}`)
    );
  }
  
  const { slug } = queryResult.data;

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

  const petitionId = petitionRef.id;
  
  if (method === "GET") {
    try {
      const paginationResult = SignaturePaginationSchema.safeParse(req.query);
      
      if (!paginationResult.success) {
        return res.status(400).json(
          errorResponse(`Invalid pagination parameters: ${paginationResult.error.message}`)
        );
      }
      
      const { page, limit, with_comment, is_featured } = paginationResult.data;
      
      // Calculate offset for pagination
      const offset = (page - 1) * limit;
      
      // Fetch signatures with pagination
      let query = supabase
        .from("petition_signatures")
        .select(`
          id,
          petition_id,
          signer_id,
          comment,
          is_public,
          display_name,
          invite_code,
          created_at,
          updated_at,
          profiles:signer_id(
            id, 
            image_url,
            x_handle,
            wallet_address
          )
        `, { count: "exact" })
        .eq("petition_id", petitionId)
        .order("created_at", { ascending: false });
        
      if (with_comment === true) {
        query = query.not("comment", "is", null);
      }

      if (is_featured === true) {
        query = query.eq("is_featured", true);
      }
      
      // Apply pagination
      const { data: signatures, error: signaturesError, count } = await query
        .range(offset, offset + limit - 1);
        
      if (signaturesError) {
        console.error("Error fetching signatures:", signaturesError);
        return res.status(500).json(
          errorResponse("fetch_signatures_failed", "Error fetching signatures. Please try again.")
        );
      }
      
      // Calculate total pages
      const totalPages = Math.ceil((count || 0) / limit);
      
      // Transform the signatures to match the expected format
      const transformedSignatures: PetitionSignature[] = (signatures || []).map(signature => {
        const signer = signature.profiles as unknown as Profile;
        
        return {
          id: signature.id,
          petition_id: signature.petition_id,
          signer_id: signature.signer_id,
          comment: signature.comment,
          is_public: signature.is_public,
          display_name: signature.is_public ? signature.display_name : "Anonymous",
          invite_code: signature.invite_code,
          created_at: signature.created_at,
          updated_at: signature.updated_at,
          signer: {
            first_name: signer.first_name,
            last_name: signer.last_name,
            image_url: signer.image_url,
            x_handle: signer.x_handle,
            wallet_address: signer.wallet_address,
          },
        };
      });
      
      return res.status(200).json(
        successResponse({
          signatures: transformedSignatures,
          pagination: {
            total_count: count || 0,
            total_pages: totalPages,
            current_page: page,
            items_per_page: limit
          }
        })
      );
    } catch (error) {
      console.error("Error fetching signatures:", error);
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "POST") {
    try {
      // Validate request body
      const validationResult = ExtendedSignatureSchema.safeParse(req.body);
      if (!validationResult.success) {
        return res.status(400).json(  
          errorResponse(`Invalid signature data: ${validationResult.error.message}`)
        );
      }
      
      let { amount, comment, is_public, display_name, referral_code } = validationResult.data;
      
      // Get signerId from authenticated user
      const signerId = await getAllAuthUserProfileId(req, supabase);
      
      // First, verify petition exists
      try {
        const { data: petition, error: petitionError } = await supabase
          .from("petitions")
          .select(`
            id,
            status
          `)
          .eq("id", petitionId)
          .single();
        
        if (petitionError || !petition) {
          return res.status(404).json(
            errorResponse("Petition not found")
          );
        }
        
        // if (petition.status !== "active" && petition.status !== "hidden") {
        //   return res.status(400).json(
        //     errorResponse("Cannot sign a petition that is not active")
        //   );
        // }
      } catch (petitionCheckError) {
        console.error("Error verifying petition:", petitionCheckError);
        return res.status(500).json(
          errorResponse("verify_petition_failed", "Error verifying petition. Please try again.")
        );
      }
      
      // Create signature with unique invite code atomically (prevents all race conditions)
      // Note: RPC function handles duplicate signature checking internally
      const { data: signatureArray, error: signatureError } = await supabase
        .rpc("create_petition_signature", {
          p_petition_id: petitionId,
          p_signer_id: signerId,
          p_amount: amount,
          p_display_name: display_name,
          p_comment: comment,
          p_is_public: is_public,
          p_notify_event: req.body.notify_event !== undefined ? req.body.notify_event : true,
        });
      
      if (signatureError) {
        console.error("Error creating signature:", signatureError);
        
        // Handle specific errors from the RPC function
        if (signatureError.code === "23505") {
          return res.status(200).json(
            successResponse({
              message: "You have already signed this petition"
            })
          );
        }
        
        // Check for edge function trigger errors
        if (signatureError.code === "XX000" && signatureError.message?.includes("Quote command")) {
          console.error("Edge function trigger error:", signatureError);
          return res.status(500).json(
            errorResponse("Signature created but notification services are temporarily unavailable. Your signature has been recorded.")
          );
        }
        
        throw new Error(`Failed to create signature: ${signatureError.message}`);
      }
      
      if (!signatureArray || signatureArray.length === 0) {
        throw new Error("No signature data returned from database");
      }
      
      const signature = signatureArray[0];
      
      // If a referral code was provided, validate and prepare for referral tracking
      let referrerSignature = null;
      if (referral_code) {
        console.log("Processing referral code:", referral_code);
        console.log("Looking up referrer with uppercase code:", referral_code.toUpperCase());
        
        const { data: referrer, error: referrerError } = await supabase
          .from("petition_signatures")
          .select("id, signer_id, invite_code")
          .eq("petition_id", petitionId)
          .eq("invite_code", referral_code.toUpperCase())
          .single();
        
        console.log("Referrer lookup result:", {
          data: referrer,
          error: referrerError
        });
        
        if (referrerError) {
          console.warn(`Invalid referral code provided: ${referral_code}`, referrerError);
          // Don't fail the signup for invalid referral codes, just ignore them
        } else {
          referrerSignature = referrer;
          console.log("Valid referrer found:", referrerSignature);
        }
      } else {
        console.log("No referral code provided");
      }
      
      console.log("Signature created successfully:", signature);
      console.log("Referrer signature present?", !!referrerSignature);
      
      // If we have a valid referrer, create the referral record
      if (referrerSignature) {
        console.log("Creating referral record...");
        console.log("Referral data:", {
          petition_id: petitionId,
          referrer_signature_id: referrerSignature.id,
          referred_signature_id: signature.id,
          referrer_invite_code: referrerSignature.invite_code,
        });
        
        try {
          const { data: referralData, error: referralError } = await supabase
            .from("petition_referrals")
            .insert({
              petition_id: petitionId,
              referrer_signature_id: referrerSignature.id,
              referred_signature_id: signature.id,
              referrer_invite_code: referrerSignature.invite_code,
            })
            .select()
            .single();
            
          console.log("Referral creation result:", {
            data: referralData,
            error: referralError
          });
          
          if (referralError) {
            console.error("Failed to create referral:", referralError);
          } else {
            console.log("Referral created successfully!");
          }
        } catch (referralError) {
          console.error("Error creating referral record:", referralError);
          // Don't fail the signature creation if referral tracking fails
        }
      } else {
        console.log("No referrer signature, skipping referral creation");
      }
      
      // Return success with data and email flag
      return res.status(201).json(
        successResponse({
          ...signature,
          referral_created: !!referrerSignature,
        })
      );
    } catch (error) {
      console.error("Error in signature API:", error);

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
