// DEPRECATED (architecture v2, 2026-10-12): no caller left (its only hook is imported by nothing). Do not use from app/. See docs/features/api/route-ledger.md.
import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { KOLMomentsQuerySchema, CreateKOLMomentSchema } from "@/schemas/kol";
import { KOLMoment } from "@/interfaces/kol";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { NODE_TYPE_KOL } from "@/constants";
import { determineNodeType, formatTwitterHandle } from "@/utils/utils";

/**
 * Validates if the given X handle belongs to a valid KOL.
 * Checks profiles using the speaker-discovery filter:
 *   - profile_type='reserved' → scraped/unclaimed KOL profile
 *   - node_type='kol' → claimed user who has KOL status
 * The legacy reserved_profiles table is frozen; profiles is the complete source of truth.
 * @param supabase - Supabase client instance
 * @param x_handle - The X handle to validate
 * @returns Promise<boolean> - true if valid KOL, false otherwise
 */
async function isValidKOL(supabase: any, x_handle: string | null): Promise<boolean> {
  // Return false if x_handle is null or empty
  if (!x_handle) {
    return false;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, node_type, x_follower_count, profile_type")
    .eq("x_handle", x_handle)
    .or("profile_type.eq.reserved,node_type.eq.kol")
    .maybeSingle();

  if (error || !profile) {
    return false;
  }

  // Claimed KOL: node_type is explicitly set to 'kol'
  if (profile.node_type === NODE_TYPE_KOL) {
    return true;
  }

  // Reserved (scraped) profile: derive KOL status from follower count
  if (profile.profile_type === "reserved") {
    return determineNodeType(profile.x_follower_count) === NODE_TYPE_KOL;
  }

  return false;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<KOLMoment | { moments: KOLMoment[]; pagination?: any }>>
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
      rateLimit: { maxRequests: 10, windowMs: 60000 }, // Moderate rate limiting for moments
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  }
  
  const supabase = createBackendSupabaseClient(req);

  if (method === "GET") {
    // Validate query parameters
    const validationResult = KOLMomentsQuerySchema.safeParse(req.query);

    if (!validationResult.success) {
      return res.status(400).json(
        errorResponse(`Invalid parameters: ${validationResult.error.issues.map(issue => issue.message).join(", ")}`)
      );
    }

    const { x_handle: rawXHandle, page, limit, status } = validationResult.data;
    // profiles and kol_moments store @-prefixed lowercase handles.
    const x_handle = formatTwitterHandle(rawXHandle);

    try {
      // Verify KOL profile exists and has correct node_type
      const validKOL = await isValidKOL(supabase, x_handle);

      if (!validKOL) {
        return res.status(404).json(
          errorResponse("KOL profile not found or does not have KOL status")
        );
      }

      const itemsPerPage = limit ?? 20;
      const currentPage = page ?? 1;
      const offset = (currentPage - 1) * itemsPerPage;

      // Build the query for moments
      let query = supabase
        .from("kol_moments")
        .select(`
          id,
          x_handle,
          fan_id,
          asset_url,
          status,
          why_submitted,
          created_at,
          updated_at,
          profiles:fan_id (
            id,
            first_name,
            last_name,
            x_handle,
            image_url
          )
        `, { count: "exact" })
        .eq("x_handle", x_handle)
        .order("created_at", { ascending: false });

      const hasPending = status.includes("pending");
      const otherStatuses = status.filter(s => s !== "pending");

      let queryFilters: string[] = [];

      // Handle pending moments - requires authentication
      if (hasPending) {
        try {
          const userProfileId = await getAllAuthUserProfileId(req, supabase);
          queryFilters.push(`and(status.eq.pending,fan_id.eq.${userProfileId})`);
        } catch (error) {
          // User not authenticated - skip pending moments
        }
      }

      // Handle other statuses
      if (otherStatuses.length > 0) {
        queryFilters.push(`status.in.(${otherStatuses.join(",")})`);
      }

      // Apply combined filters or return empty if no valid filters
      if (queryFilters.length > 0) {
        query = query.or(queryFilters.join(","));
      } else {
        // No valid filters - return empty results
        query = query.eq("id", "00000000-0000-0000-0000-000000000000");
      }

      // limit to first 10 moments
      query = query.limit(10);

      // Query for paginated moments
      const { data: moments, error: momentsError, count } = await query;
      if (momentsError) {
        console.error("[kols/moments/index] fetch moments failed", momentsError);
        return res.status(500).json(
          errorResponse("fetch_moments_failed", "Couldn't fetch moments. Please try again.")
        );
      }

      return res.status(200).json(
        successResponse({
          moments: moments as KOLMoment[],
        })
      );
    } catch (error) {
      console.error("Error fetching KOL moments:", error);
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "POST") {
    try {
      const userProfileId = await getAllAuthUserProfileId(req, supabase);

      // Validate request body
      const bodyValidation = CreateKOLMomentSchema.safeParse(req.body);

      if (!bodyValidation.success) {
        return res.status(400).json(
          errorResponse(`Invalid request body: ${bodyValidation.error.issues.map(issue => issue.message).join(", ")}`)
        );
      }

      const { x_handle: rawXHandle, asset_url, why_submitted } = bodyValidation.data;
      const x_handle = formatTwitterHandle(rawXHandle);
      if (!x_handle) {
        return res.status(400).json(errorResponse("Invalid x_handle"));
      }

      // Check if KOL profile exists and has correct node_type
      const validKOL = await isValidKOL(supabase, x_handle);

      if (!validKOL) {
        return res.status(404).json(
          errorResponse("KOL profile not found or does not have KOL status")
        );
      }

      // Create new KOL moment
      const { data: newMoment, error: createError } = await supabase
        .from("kol_moments")
        .insert({
          x_handle,
          fan_id: userProfileId,
          asset_url,
          why_submitted,
          status: "pending" // New moments start as pending
        })
        .select()
        .single();

      if (createError) {
        console.error("[kols/moments/index] create moment failed", createError);
        return res.status(500).json(
          errorResponse("create_moment_failed", "Couldn't create moment. Please try again.")
        );
      }

      return res.status(201).json(
        successResponse(newMoment as KOLMoment)
      );
    } catch (error) {
      console.error("Error creating KOL moment:", error);

      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json({
          success: false,
          error: "unauthorized",
          message: "Please sign in to continue.",
        });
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
