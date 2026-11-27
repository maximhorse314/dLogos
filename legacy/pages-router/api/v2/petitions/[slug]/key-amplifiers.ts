import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";

// interfaces
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { KeyAmplifier } from "@/interfaces/petition";
import { withPublicReadApi } from "@/utils/apiSecurity";

// Define the type for the RPC function JSON return
interface RPCResponse {
  amplifiers: KeyAmplifier[];
  total_count: number;
}

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid petition slug"),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

/**
 * API endpoint for fetching key amplifiers for a petition by slug
 * Uses the get_key_amplifiers RPC function for optimal performance
 * 
 * @param req - Next.js API request
 * @param res - Next.js API response
 * @returns Promise<void>
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Apply security for public key amplifiers access
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { method } = req;

  if (method !== "GET") {
    return res.status(405).json(
      errorResponse(`Method ${method} Not Allowed`)
    );
  }

  const supabase = createBackendSupabaseClient(req);

  // Validate query params
  const queryResult = QuerySchema.safeParse(req.query);

  if (!queryResult.success) {
    return res.status(400).json(
      errorResponse(`Invalid parameters: ${queryResult.error.message}`)
    );
  }

  const { slug, limit } = queryResult.data;

  try {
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

    // Use the RPC function to get key amplifiers efficiently
    // The function returns a JSON object with amplifiers array and total_count
    const { data: rpcResult, error: amplifiersError } = await supabase
      .rpc("get_key_amplifiers", {
        petition_uuid: petitionId,
        limit_count: limit || null
      });

    if (amplifiersError) {
      console.error("Error fetching key amplifiers:", amplifiersError);
      return res.status(500).json(
        errorResponse("fetch_key_amplifiers_failed", "Error fetching key amplifiers. Please try again.")
      );
    }

    // Handle empty results
    if (!rpcResult) {
      return res.status(200).json(
        successResponse({
          key_amplifiers: [],
          total_count: 0,
        })
      );
    }

    // Parse the JSON result from the RPC function
    const result: RPCResponse = rpcResult as RPCResponse;
    const { amplifiers, total_count } = result;

    // Handle case where there are no amplifiers
    if (!amplifiers || amplifiers.length === 0) {
      return res.status(200).json(
        successResponse({
          key_amplifiers: [],
          total_count: total_count || 0,
        })
      );
    }
    
    return res.status(200).json(
      successResponse({
        key_amplifiers: amplifiers,
        total_count: Number(total_count),
      })
    );
  } catch (error) {
    console.error("Error in key amplifiers API:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
} 
