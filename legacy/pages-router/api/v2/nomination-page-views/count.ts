import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { z } from "zod";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

// Either identity resolves a nomination. nominee_profile_id is the canonical
// one (and the only one an X-less nominee has); x_handle stays accepted for
// legacy callers. Requiring at least one keeps the old "handle is mandatory"
// guarantee without making it the only option.
const GetPageViewsSchema = z
  .object({
    podcast_id: z.string().uuid("Invalid podcast ID format"),
    x_handle: z
      .string()
      .optional()
      .refine((val) => !val || isValidTwitterHandle(val), {
        message: "Invalid X handle format",
      })
      .transform((val) => (val ? formatTwitterHandle(val) : val)),
    nominee_profile_id: z.string().uuid("Invalid nominee profile ID format").optional(),
  })
  .refine((v) => !!v.x_handle || !!v.nominee_profile_id, {
    message: "Either x_handle or nominee_profile_id is required",
  });

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ count: number }>>
) {
  const { method } = req;

  if (method !== "GET") {
    return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  try {
    // Validate query parameters
    const queryValidation = GetPageViewsSchema.safeParse(req.query);
    if (!queryValidation.success) {
      return res.status(400).json(
        errorResponse(
          `Invalid query parameters: ${queryValidation.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")}`
        )
      );
    }

    const { podcast_id, x_handle, nominee_profile_id } = queryValidation.data;

    // Get count using RPC function
    const { data: count, error: countError } = await supabase.rpc("get_nomination_page_views", {
      p_podcast_id: podcast_id,
      p_x_handle: x_handle || null,
      p_nominee_profile_id: nominee_profile_id || null,
    });

    if (countError) {
      console.error("Error fetching page view count:", countError);
      return res.status(500).json(errorResponse("fetch_count_failed", "Couldn't fetch count. Please try again."));
    }

    return res.status(200).json(successResponse({ count: count || 0 }));
  } catch (error) {
    console.error("Error fetching page views count:", error);
    return res.status(500).json(errorResponse("internal_error", "Something went wrong. Please try again."));
  }
}
