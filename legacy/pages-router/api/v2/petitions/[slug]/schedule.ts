import { createBackendSupabaseClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { ScheduleUpdateSchema } from "@/schemas/petition";
import { withApiSecurity } from "@/utils/apiSecurity";
import { getDeepAuthUserProfileId } from "@/utils/authServer";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid petition slug")
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Apply security for authenticated petition scheduling
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["PUT", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // Stricter for scheduling operations
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { method } = req;

  // Validate query params
  const queryResult = QuerySchema.safeParse(req.query);

  if (!queryResult.success) {
    return res.status(400).json(
      errorResponse("Invalid petition slug")
    );
  }

  const { slug } = queryResult.data;
  const supabase = createBackendSupabaseClient(req);

  // First, convert slug to ID
  const { data: petitionRef, error: slugError } = await supabase
    .from("petitions")
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  if (slugError) {
    console.error("Error fetching petition by slug:", slugError);
    return res.status(slugError.code === "PGRST116" ? 404 : 500)
      .json(
        errorResponse(slugError.code === "PGRST116" ? "Petition not found" : "Failed to fetch petition")
      );
  }

  const id = petitionRef.id;

  if (method === "PUT") {
    try {
      // Get authenticated user's profile ID
      const userProfileId = await getDeepAuthUserProfileId(req, supabase);

      // Validate that the user is the petition creator
      const { data: petition, error: petitionError } = await supabase
        .from("petitions")
        .select("creator_id")
        .eq("id", id)
        .is("deleted_at", null)
        .single();

      if (petitionError) {
        return res.status(petitionError.code === "PGRST116" ? 404 : 500).json(
          errorResponse(petitionError.code === "PGRST116" ? "Petition not found" : "Failed to fetch petition")
        );
      }

      // Check if the current user is the creator
      if (petition.creator_id !== userProfileId) {
        return res.status(403).json(
          errorResponse("Forbidden - Only the creator can update this petition's schedule")
        );
      }

      // Validate the update data
      const validationResult = ScheduleUpdateSchema.safeParse(req.body);

      if (!validationResult.success) {
        return res.status(400).json(
          errorResponse(`Invalid update data: ${validationResult.error.message}`)
        );
      }

      const updateData = validationResult.data;

      // Update the petition schedule
      const { error: updateError } = await supabase
        .from("petitions")
        .update({
          scheduled_at: updateData.scheduled_at,
          location: updateData.location,
        })
        .eq("id", id);

      if (updateError) {
        console.error("[petitions/[slug]/schedule] Failed to update schedule", updateError);
        return res.status(500).json(
          errorResponse("update_schedule_failed", "Failed to update schedule. Please try again.")
        );
      }

      return res.status(200).json(
        successResponse({ updated: true })
      );
    } catch (error) {
      console.error("Error updating petition schedule:", error);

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
