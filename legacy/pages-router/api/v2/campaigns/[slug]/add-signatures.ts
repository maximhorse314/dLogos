import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail, formatTwitterHandle, extractNameFromXHandle } from "@/utils/utils";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { ApifyService } from "@/services/apify";
import { storeXPhoto } from "@/services/profilePhotoService";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
});

const AddSignaturesSchema = z.object({
  handles: z.array(z.string().min(1)).min(1, "At least one handle is required"),
  tweetUrls: z.record(z.string()).optional(), // Map of handle -> tweet URL (optional)
});

interface SignerProfile {
  id: string;
  firstName: string;
  lastName: string | null;
  imageUrl: string | null;
  xHandle: string;
}

/**
 * Get or create a signer profile in the profiles table.
 *
 * Flow:
 * 1. Check if exists in profiles table by x_handle
 * 2. If not, scrape from Apify
 * 3. Create profile in profiles table with node_type based on follower count
 * 4. Return the profile id and data
 */
async function getOrCreateSignerProfile(
  xHandle: string,
  serviceRoleClient: any,
  apifyService: ApifyService
): Promise<SignerProfile> {
  const normalizedHandle = formatTwitterHandle(xHandle) || xHandle;
  const cleanHandle = extractNameFromXHandle(normalizedHandle);

  // Check if profile exists in profiles table
  const { data: existingProfile, error: profileError } = await serviceRoleClient
    .from("profiles")
    .select("id, first_name, last_name, image_url, x_handle")
    .eq("x_handle", normalizedHandle)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Failed to check profiles: ${profileError.message}`);
  }

  if (existingProfile) {
    return {
      id: existingProfile.id,
      firstName: existingProfile.first_name || cleanHandle,
      lastName: existingProfile.last_name || null,
      imageUrl: existingProfile.image_url || null,
      xHandle: normalizedHandle,
    };
  }

  // Scrape from Apify
  const apifyData = await apifyService.getUserProfile(cleanHandle);

  if (!apifyData || apifyData.status !== "active" || !apifyData.id) {
    throw new Error(`Failed to scrape profile from X: ${normalizedHandle}`);
  }

  const apifyProfileData = {
    first_name: apifyData.name?.split(" ")[0] || null,
    last_name: apifyData.name?.split(" ").slice(1).join(" ") || null,
    bio: apifyData.desc || null,
    image_url: await storeXPhoto(apifyData.avatar?.replace("_normal", "") || null),
    x_follower_count: apifyData.sub_count || null,
  };

  // Determine node_type based on follower count (10k+ = kol, otherwise fan)
  const nodeType =
    (apifyProfileData?.x_follower_count || 0) >= 10000 ? "kol" : "fan";

  // Create profile in profiles table
  const { data: newProfile, error: createProfileError } = await serviceRoleClient
    .from("profiles")
    .insert({
      x_handle: normalizedHandle,
      username: cleanHandle,
      first_name: apifyProfileData?.first_name || null,
      last_name: apifyProfileData?.last_name || null,
      image_url: apifyProfileData?.image_url || null,
      bio: apifyProfileData?.bio || null,
      node_type: nodeType,
    })
    .select("id, first_name, last_name, image_url, x_handle")
    .single();

  if (createProfileError) {
    // If profile already exists (race condition), fetch it
    if (createProfileError.code === "23505") {
      const { data: existingP } = await serviceRoleClient
        .from("profiles")
        .select("id, first_name, last_name, image_url, x_handle")
        .eq("x_handle", normalizedHandle)
        .single();

      if (existingP) {
        return {
          id: existingP.id,
          firstName: existingP.first_name || cleanHandle,
          lastName: existingP.last_name || null,
          imageUrl: existingP.image_url || null,
          xHandle: normalizedHandle,
        };
      }
    }
    throw new Error(`Failed to create profile: ${createProfileError.message}`);
  }

  return {
    id: newProfile.id,
    firstName: newProfile.first_name || cleanHandle,
    lastName: newProfile.last_name || null,
    imageUrl: newProfile.image_url || null,
    xHandle: normalizedHandle,
  };
}

/**
 * Creates a campaign signature for a signer, linked to their profile
 */
async function createCampaignSignature(
  campaignId: string,
  signerProfile: SignerProfile,
  serviceRoleClient: any
): Promise<{ id: string; alreadyExists: boolean }> {
  // Check if signature already exists for this signer in this campaign
  const { data: existingSignature } = await serviceRoleClient
    .from("campaign_signatures")
    .select("id")
    .eq("campaign_id", campaignId)
    .eq("signer_id", signerProfile.id)
    .maybeSingle();

  if (existingSignature) {
    return { id: existingSignature.id, alreadyExists: true };
  }

  // Generate display name (FirstName L. format)
  const displayName = signerProfile.lastName
    ? `${signerProfile.firstName} ${signerProfile.lastName.charAt(0)}.`
    : signerProfile.firstName;

  // Create new signature linked to the profile
  // Note: x_handle and source columns require migration 20260112100000
  const { data: newSignature, error } = await serviceRoleClient
    .from("campaign_signatures")
    .insert({
      campaign_id: campaignId,
      signer_id: signerProfile.id,  // Link to profiles table
      first_name: signerProfile.firstName,
      last_name: signerProfile.lastName,
      display_name: displayName,
      is_public: true,
    })
    .select("id")
    .single();

  if (error) {
    // Handle unique constraint violation (race condition)
    if (error.code === "23505") {
      const { data: existingSig } = await serviceRoleClient
        .from("campaign_signatures")
        .select("id")
        .eq("campaign_id", campaignId)
        .eq("signer_id", signerProfile.id)
        .single();

      if (existingSig) {
        return { id: existingSig.id, alreadyExists: true };
      }
    }
    throw new Error(`Failed to create signature: ${error.message}`);
  }

  return { id: newSignature.id, alreadyExists: false };
}

/**
 * Admin endpoint to add campaign signatures from X handles.
 *
 * Flow:
 * 1. Validates admin access (dLogos email required)
 * 2. For each X handle:
 *    a. Scrape profile from X via Apify
 *    b. Create profile in profiles table (or use existing)
 *    c. Create campaign signature linked to profile with source='admin'
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 100, windowMs: 30000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) {
    return res.status(401).json(errorResponse("Authentication failed"));
  }

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  try {
    const supabase = createBackendSupabaseClient(req);
    const serviceRoleClient = createBackendServiceRoleClient();
    const requesterProfileId = await getAllAuthUserProfileId(req, supabase);

    // Validate requester has admin access
    const { data: requesterProfile, error: requesterProfileError } = await supabase
      .from("profiles")
      .select("email")
      .eq("id", requesterProfileId)
      .single();

    if (requesterProfileError) {
      console.error("[campaigns/[slug]/add-signatures] Failed to fetch requester profile", requesterProfileError);
      return res.status(500).json(
        errorResponse("fetch_requester_profile_failed", "Failed to fetch requester profile. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res
        .status(403)
        .json(errorResponse("Access denied. Only admins with dlogos email can perform this action"));
    }

    // Validate query params
    const queryResult = QuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      return res.status(400).json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
    }

    const { slug } = queryResult.data;

    // Validate request body
    const bodyResult = AddSignaturesSchema.safeParse(req.body);
    if (!bodyResult.success) {
      const errorMessage = bodyResult.error.issues
        .map((err) => `${err.path.join(".")}: ${err.message}`)
        .join(", ");
      return res.status(400).json(errorResponse(`Validation error: ${errorMessage}`));
    }

    const { handles } = bodyResult.data;

    // Get campaign
    const { data: campaign, error: campaignError } = await supabase
      .from("campaigns")
      .select("id, title")
      .eq("slug", slug)
      .is("deleted_at", null)
      .single();

    if (campaignError || !campaign) {
      return res.status(404).json(errorResponse("Campaign not found"));
    }

    // Initialize Apify service
    const apifyService = new ApifyService();

    // Process each handle
    const results: Array<{
      handle: string;
      success: boolean;
      alreadyExists?: boolean;
      profileCreated?: boolean;
      error?: string;
      message?: string;
    }> = [];

    for (const handle of handles) {
      try {
        const normalizedHandle = formatTwitterHandle(handle) || handle;

        // Get or create signer profile in profiles table
        const signerProfile = await getOrCreateSignerProfile(
          normalizedHandle,
          serviceRoleClient,
          apifyService
        );

        // Create campaign signature linked to profile
        const { id, alreadyExists } = await createCampaignSignature(
          campaign.id,
          signerProfile,
          serviceRoleClient
        );

        results.push({
          handle: normalizedHandle,
          success: true,
          alreadyExists,
          profileCreated: !alreadyExists,
        });
      } catch (error) {
        console.error(`Error adding signature for ${handle}:`, error);
        results.push({
          handle,
          success: false,
          error: "add_signature_failed",
          message: "Couldn't add this signature.",
        });
      }
    }

    const successCount = results.filter((r) => r.success && !r.alreadyExists).length;
    const alreadyExistsCount = results.filter((r) => r.success && r.alreadyExists).length;
    const failCount = results.filter((r) => !r.success).length;

    let message = `Added ${successCount} signature(s)`;
    if (alreadyExistsCount > 0) {
      message += `, ${alreadyExistsCount} already existed`;
    }
    if (failCount > 0) {
      message += `, ${failCount} failed`;
    }

    return res.status(200).json(
      successResponse({
        message,
        results,
        successCount,
        alreadyExistsCount,
        failCount,
      })
    );
  } catch (error) {
    console.error("Error in add-signatures:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
