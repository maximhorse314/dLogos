import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { Profile } from "@/interfaces/petition";
import { formatTwitterHandle, isDLogosEmail } from "@/utils/utils";
import { NODE_TYPE_THRESHOLD } from "@/constants";
import { listHostedPodcasts } from "@/services/podcastHosts";
import { ProfileUsernameQuerySchema } from "@/schemas/profile";

// PUT body: admin-only update of the display-name override.
const UpdateProfileTitleSchema = z.object({
  custom_title: z.string().max(200).nullable(),
});

/**
 * Resolve a profile row from the `[username]` path segment, which may be a
 * `username`, a canonical `x_handle`, or a `slug`. Returns the raw row (or
 * null). Mirrors the lookup order used by the GET handler.
 */
async function resolveProfileRow(
  supabase: ReturnType<typeof createBackendSupabaseClient>,
  username: string,
) {
  const byUsername = await supabase
    .from("profiles")
    .select("*")
    .eq("username", username)
    .maybeSingle();
  if (byUsername.data) return byUsername.data;

  const xHandleSearch = formatTwitterHandle(username);
  if (xHandleSearch) {
    const byHandle = await supabase
      .from("profiles")
      .select("*")
      .eq("x_handle", xHandleSearch)
      .maybeSingle();
    if (byHandle.data) return byHandle.data;
  }

  const slugSearch = username.replace(/^@/, "").toLowerCase();
  const bySlug = await supabase
    .from("profiles")
    .select("*")
    .eq("slug", slugSearch)
    .maybeSingle();
  return bySlug.data ?? null;
}

/** The shows this profile hosts; [] (logged) when the read fails, so the profile still loads. */
async function fetchHostedPodcasts(
  supabase: ReturnType<typeof createBackendSupabaseClient>,
  profileId: string | null | undefined,
) {
  if (!profileId) return [];
  try {
    return await listHostedPodcasts(supabase, profileId);
  } catch (error) {
    console.error("Error fetching hosted podcasts:", error);
    return [];
  }
}

/**
 * Profile Lookup API Endpoint
 * 
 * @description Retrieves user profile information by searching for a username.
 * Implements a three-step search strategy against the `profiles` table:
 * 1. By `username` column (authenticated users)
 * 2. By `x_handle` (canonical @-prefixed lowercase)
 * 3. By `slug` (unclaimed speakers whose slug equals their handle)
 *
 * @route GET /api/v2/profiles/[username]
 * @param {string} username - The username to search for (case-insensitive)
 *
 * @returns {ApiResponse<Profile>} Profile data with the following behavior:
 * - If found: Returns the profile with computed `node_type` if not stored
 * - If not found: Returns 404 error
 * 
 * @example
 * // Request: GET /api/v2/profiles/john_doe
 * // Response for registered user:
 * {
 *   "success": true,
 *   "error": null,
 *   "data": {
 *     "id": "uuid",
 *     "username": "john_doe",
 *     "first_name": "John",
 *     "last_name": "Doe",
 *     "node_type": "fan",
 *     // ... other profile fields
 *   }
 * }
 * 
 * @example
 * // Response for reserved profile (KOL with >10k followers):
 * {
 *   "success": true,
 *   "error": null,
 *   "data": {
 *     "id": "uuid",
 *     "x_handle": "@john_doe",
 *     "first_name": "John",
 *     "last_name": "Doe",
 *     "x_follower_count": 15000,
 *     "node_type": "kol",
 *     // ... other reserved profile fields
 *   }
 * }
 * 
 * @security Public endpoint with rate limiting (20 requests per minute)
 * @access Public - No authentication required
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<Profile>>
) {
  const { method } = req;

  // Method-specific security: GET is public read, PUT requires an authenticated
  // (admin) user.
  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  } else if (method === "PUT") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["PUT", "OPTIONS"],
      requireAuth: true,
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  } else {
    return res.status(405).json(
      errorResponse(`Method ${method} Not Allowed`)
    );
  }

  const supabase = createBackendSupabaseClient(req);

  // PUT: admin-only update of the profile's display-name override (custom_title)
  if (method === "PUT") {
    return handleUpdateTitle(req, res, supabase);
  }

  try {
    // Validate username parameter using Zod schema
    const validationResult = ProfileUsernameQuerySchema.safeParse(req.query);
    
    if (!validationResult.success) {
      const errorMessage = validationResult.error.errors
        .map(err => err.message)
        .join(", ");
      return res.status(400).json(
        errorResponse(`Validation error: ${errorMessage}`)
      );
    }

    const { username } = validationResult.data;

    // First, search in the profiles table by username
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("username", username)
      .maybeSingle();

    if (profileError) {
      console.error("Error searching profiles table:", profileError);
      return res.status(500).json(
        errorResponse("searching_profiles_by_username_failed", "Something went wrong while searching profiles. Please try again.")
      );
    }

    // If found in profiles table, return it
    if (profile) {
      const hostedPodcasts = await fetchHostedPodcasts(supabase, profile.id);
      return res.status(200).json(
        successResponse({
          ...profile,
          hosted_podcasts: hostedPodcasts,
          is_registered: true,
        })
      );
    }

    // If not found by username, search profiles by x_handle (canonical @-prefixed lowercase)
    const xHandleSearch = formatTwitterHandle(username);

    let profileByHandle = null;
    if (xHandleSearch) {
      const { data, error: handleError } = await supabase
        .from("profiles")
        .select("*")
        .eq("x_handle", xHandleSearch)
        .maybeSingle();

      if (handleError) {
        console.error("Error searching profiles by x_handle:", handleError);
        return res.status(500).json(
          errorResponse("searching_profiles_by_handle_failed", "Something went wrong while searching profiles. Please try again.")
        );
      }
      profileByHandle = data;
    }

    // If still not found, try by slug (unclaimed reserved rows have a slug equal to
    // their canonicalized handle, e.g. "saylor" → slug "saylor")
    let profileBySlug = null;
    if (!profileByHandle) {
      const slugSearch = username.replace(/^@/, "").toLowerCase();
      const { data, error: slugError } = await supabase
        .from("profiles")
        .select("*")
        .eq("slug", slugSearch)
        .maybeSingle();

      if (slugError) {
        console.error("Error searching profiles by slug:", slugError);
        return res.status(500).json(
          errorResponse("searching_profiles_by_slug_failed", "Something went wrong while searching profiles. Please try again.")
        );
      }
      profileBySlug = data;
    }

    const resolvedProfile = profileByHandle ?? profileBySlug;

    // If not found in profiles at all
    if (!resolvedProfile) {
      return res.status(404).json(
        errorResponse("Profile not found")
      );
    }

    // Compute node_type from profiles.x_follower_count if not already set
    const nodeType = resolvedProfile.node_type ??
      ((resolvedProfile.x_follower_count || 0) >= NODE_TYPE_THRESHOLD ? "kol" : "fan");

    const hostedPodcasts = await fetchHostedPodcasts(supabase, resolvedProfile.id);

    const profileResponse = {
      ...resolvedProfile,
      hosted_podcasts: hostedPodcasts,
      node_type: nodeType,
      is_registered: false,
    };

    return res.status(200).json(
      successResponse(profileResponse)
    );
  } catch (error) {
    console.error("Error in profile lookup API:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

/**
 * PUT /api/v2/profiles/[username]
 *
 * Admin-only update of a profile's display-name override (`custom_title`).
 */
async function handleUpdateTitle(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<Profile>>,
  supabase: ReturnType<typeof createBackendSupabaseClient>,
) {
  try {
    const validationResult = ProfileUsernameQuerySchema.safeParse(req.query);
    if (!validationResult.success) {
      const errorMessage = validationResult.error.errors.map((e) => e.message).join(", ");
      return res.status(400).json(errorResponse(`Validation error: ${errorMessage}`));
    }
    const { username } = validationResult.data;

    const bodyResult = UpdateProfileTitleSchema.safeParse(req.body);
    if (!bodyResult.success) {
      return res.status(400).json(
        errorResponse(`Invalid request body: ${bodyResult.error.message}`)
      );
    }
    const newTitle = bodyResult.data.custom_title?.trim() || null;

    // Admin check: the authenticated user's profile email must be a dLogos email.
    let isAdmin = false;
    try {
      const requesterProfileId = await getAllAuthUserProfileId(req, supabase);
      const { data: requesterProfile } = await supabase
        .from("profiles")
        .select("email")
        .eq("id", requesterProfileId)
        .single();
      if (requesterProfile?.email && isDLogosEmail(requesterProfile.email)) {
        isAdmin = true;
      }
    } catch (authError) {
      console.warn("Admin profile lookup failed:", authError);
    }
    if (!isAdmin) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    const profileRow = await resolveProfileRow(supabase, username);
    if (!profileRow) {
      return res.status(404).json(errorResponse("Profile not found"));
    }

    // RLS on `profiles` restricts updates to the owning user, so admin writes
    // to arbitrary speaker profiles go through the service-role client.
    const service = createBackendServiceRoleClient();
    const { data: updated, error: updateError } = await service
      .from("profiles")
      .update({ custom_title: newTitle, updated_at: new Date().toISOString() })
      .eq("id", profileRow.id)
      .select("*")
      .single();

    if (updateError || !updated) {
      console.error("Error updating profile custom_title:", updateError);
      return res.status(500).json(
        errorResponse("updating_profile_failed", "Something went wrong while updating profile. Please try again.")
      );
    }

    const hostedPodcasts = await fetchHostedPodcasts(supabase, updated.id);
    return res.status(200).json(
      successResponse({ ...updated, hosted_podcasts: hostedPodcasts })
    );
  } catch (error) {
    console.error("Error updating profile title:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
