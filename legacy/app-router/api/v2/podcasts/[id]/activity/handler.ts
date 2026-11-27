import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { z } from "zod";
import {
  assemblePodcastActivity,
  type PodcastActivity,
} from "@/lib/podcast/assembleActivity";

// Re-export the activity type so existing imports from this module keep working.
export type { PodcastActivity } from "@/lib/podcast/assembleActivity";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PodcastActivity[]>>,
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const podcastIdSchema = z.object({
    id: z.string().uuid("Invalid podcast ID format"),
  });
  const idValidation = podcastIdSchema.safeParse(req.query);

  if (!idValidation.success) {
    return res
      .status(400)
      .json(
        errorResponse(
          `Invalid podcast ID: ${idValidation.error.issues.map((issue) => issue.message).join(", ")}`,
        ),
      );
  }

  // Canonical guest scoping — profile id works for X-less nominees, where a
  // handle param can't exist. Wins over speaker_x_handle when both are sent.
  const profileIdValidation = z
    .string()
    .uuid("Invalid speaker profile ID format")
    .optional()
    .safeParse(
      req.query.speaker_profile_id ? String(req.query.speaker_profile_id) : undefined,
    );
  if (!profileIdValidation.success) {
    return res.status(400).json(errorResponse("Invalid speaker profile ID"));
  }

  const supabase = createBackendSupabaseClient(req);
  const podcastId = idValidation.data.id;
  const limit = parseInt(req.query.limit as string) || 30;
  const speakerProfileId = profileIdValidation.data ?? null;
  const speakerXHandle = req.query.speaker_x_handle
    ? String(req.query.speaker_x_handle)
    : null;

  try {
    const activities = await assemblePodcastActivity(supabase, {
      podcastId,
      speakerProfileId,
      speakerXHandle: speakerProfileId ? null : speakerXHandle,
      limit,
    });
    return res.status(200).json(successResponse(activities));
  } catch (error) {
    console.error("Error fetching podcast activity:", error);
    return res.status(500).json(errorResponse("Failed to fetch activity"));
  }
}
