import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { PledgeSchema } from "@/schemas/petition";

// interfaces
import type { NextApiRequest, NextApiResponse } from "next";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import { PetitionBacker } from "@/interfaces/petition";
import { withApiSecurity } from "@/utils/apiSecurity";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid petition slug")
});

// Helper function to get petition ID from slug
async function getPetitionIdFromSlug(supabase: any, slug: string): Promise<string> {
  const { data: petitionRef, error: slugError } = await supabase
    .from("petitions")
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  if (slugError) {
    console.error("Error fetching petition by slug:", slugError);
    throw new Error(slugError.code === "PGRST116" ? "Petition not found" : "Failed to fetch petition");
  }

  return petitionRef.id;
}

// Helper function to create pledge and update amount atomically
async function createPledge(
  supabase: any, 
  petitionId: string, 
  backerId: string, 
  amount: number,
  isPublic: boolean
) {
  // Use Supabase RPC for atomic operation
  const { data, error } = await supabase.rpc("create_pledge", {
    p_petition_id: petitionId,
    p_backer_id: backerId,
    p_amount: amount,
    p_is_public: isPublic
  });

  if (error) {
    console.error("Error creating pledge:", error);
    
    throw new Error("Failed to create pledge");
  }

  // RPC returns an array, so get the first item
  return data[0];
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Apply security for authenticated pledge operations
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 15, windowMs: 60000 }, // Allow reasonable pledge frequency
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { method } = req;

  // Only allow POST method
  if (method !== "POST") {
    return res.status(405).json(
      errorResponse("Method not allowed")
    );
  }

  // Validate query params
  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res.status(400).json(
      errorResponse("Invalid petition slug")
    );
  }

  const { slug } = queryResult.data;
  const supabase = createBackendSupabaseClient(req);

  try {
    // Get authenticated user profile ID
    const userProfileId = await getAllAuthUserProfileId(req, supabase);

    if (!userProfileId) {
      return res.status(401).json(
        errorResponse("Unauthorized")
      );
    }
    
    // Get petition ID from slug
    const petitionId = await getPetitionIdFromSlug(supabase, slug);

    // Validate request body
    const validationResult = PledgeSchema.safeParse(req.body);
    if (!validationResult.success) {
      return res.status(400).json(
        errorResponse(`Invalid request data: ${validationResult.error.message}`)
      );
    }

    const { amount, is_public } = validationResult.data;

    // Create the pledge and update amount atomically
    const newPledge: PetitionBacker = await createPledge(supabase, petitionId, userProfileId, amount, is_public);

    return res.status(201).json(
      successResponse(newPledge)
    );

  } catch (error) {
    console.error("Error in pledge endpoint:", error);
    
    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json({
        success: false,
        error: "unauthorized",
          message: "You need to sign in to do that.",
      });
    }

    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
} 
