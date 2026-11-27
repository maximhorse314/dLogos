import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import { PetitionBacker } from "@/interfaces/petition";
import { withPublicReadApi } from "@/utils/apiSecurity";

const querySchema = z.object({
  slug: z.string().min(1, "Petition slug is required")
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Apply security for public petition backers access
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { method } = req;
  if (method === "GET") {
    
    const parseResult = querySchema.safeParse(req.query);

    if (!parseResult.success) {
      const errorMsg = parseResult.error.errors.map(e => e.message).join(", ");
      return res.status(400).json(
        errorResponse(errorMsg)
      );
    }
    
    const { slug } = parseResult.data;
    const supabase = createBackendSupabaseClient(req);

    try {
      // First, get the petition ID from the slug
      const { data: petition, error: petitionError } = await supabase
        .from("petitions")
        .select("id, goal_amount, current_amount")
        .eq("slug", slug)
        .is("deleted_at", null)
        .single();

      if (petitionError || !petition) {
        return res.status(404).json(
          errorResponse("Petition not found")
        );
      }

      // Use database aggregation to get top backers with their total amounts
      // This is much more performant than aggregating in JavaScript
      const { data: topBackers, error: backersError } = await supabase
        .rpc("get_top_petition_backers", {
          p_petition_id: petition.id
        });

      if (backersError) {
        console.error("Error fetching top backers:", backersError);
        return res.status(500).json(
          errorResponse("Failed to fetch backers")
        );
      }

      // Get count of distinct users who backed this petition using efficient RPC function
      const { data: totalBackersCount, error: countError } = await supabase
        .rpc("count_unique_petition_backers", {
          p_petition_id: petition.id
        });

      if (countError) {
        console.error("Error fetching unique backers count:", countError);
        return res.status(500).json(
          errorResponse("Failed to fetch backers count")
        );
      }

      // Transform the data to match the component's expected format
      const transformedBackers: PetitionBacker[] = topBackers?.map((backer: any) => {
        return {
          backer_id: backer.backer_id,
          backer: {
            first_name: backer.first_name,
            last_name: backer.last_name,
            x_handle: backer.x_handle,
            username: backer.username,
            email: backer.email,
            bio: backer.bio,
            image_url: backer.image_url,
          },
          total_amount: Number(backer.total_amount),
          // verified: !!backer.x_handle, // Consider verified if they have an x_handle
          // recent: new Date(backer.latest_pledge_date) > new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // Within last 7 days
        };
      }) ?? [];

      const responseData = {
        backers: transformedBackers,
        currentAmount: Number(petition.current_amount),
        goalAmount: Number(petition.goal_amount),
        totalBackersCount: totalBackersCount || 0,
      };

      return res.status(200).json(
        successResponse(responseData)
      );
    } catch (error) {
      console.error("Error in petition backers API:", error);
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
