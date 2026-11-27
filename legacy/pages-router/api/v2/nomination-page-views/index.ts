import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { z } from "zod";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

const TrackPageViewSchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format"),
  x_handle: z
    .string()
    .min(1, "X handle is required")
    .refine((val) => isValidTwitterHandle(val), {
      message: "Invalid X handle format",
    })
    .transform((val) => formatTwitterHandle(val)),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ count: number }>>
) {
  const { method } = req;

  if (method !== "POST") {
    return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
  }

  // Use public API security (no auth required since we track all visitors)
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 120, windowMs: 60000 }, // 120 per minute per IP
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  try {
    // Validate request body
    const bodyValidation = TrackPageViewSchema.safeParse(req.body);
    if (!bodyValidation.success) {
      return res.status(400).json(
        errorResponse(
          `Invalid request body: ${bodyValidation.error.issues.map((i) => i.message).join(", ")}`
        )
      );
    }

    const { podcast_id, x_handle } = bodyValidation.data;

    // Verify podcast exists
    const { data: podcast, error: podcastError } = await supabase
      .from("podcasts")
      .select("id")
      .eq("id", podcast_id)
      .single();

    if (podcastError || !podcast) {
      return res.status(404).json(errorResponse("Podcast not found"));
    }

    // Atomically increment page view counter
    const { data: count, error: incrementError } = await supabase.rpc(
      "increment_nomination_page_views",
      {
        p_podcast_id: podcast_id,
        p_x_handle: x_handle,
      }
    );

    if (incrementError) {
      console.error("Error incrementing page views:", incrementError);
      return res.status(500).json(
        errorResponse("track_page_view_failed", "Couldn't track page view. Please try again.")
      );
    }

    return res.status(200).json(successResponse({ count: count || 1 }));
  } catch (error) {
    console.error("Error in page view tracking handler:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
