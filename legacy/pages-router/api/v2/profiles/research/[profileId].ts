// DEPRECATED (architecture v2, 2026-10-12): no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { fetchResearchInfo } from "@/utils/aiClient";
import { withPublicReadApi } from "@/utils/apiSecurity";

// This is a temporary endpoint to fetch research for profiles

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Apply security for public profile research access
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // AI operations are expensive
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { method } = req;
  const supabase = createBackendSupabaseClient(req);
  
  if (method !== "GET") {
    return res.status(405).json(
      errorResponse(`Method ${method} Not Allowed`)
    );
  }
  
  try {
    const { profileId } = req.query;
    
    if (!profileId || typeof profileId !== "string") {
      return res.status(400).json(
        errorResponse("Profile ID parameter is required")
      );
    }
    
    // Attempt to locate the profile in the profiles table first (new canonical store).
    // Callers may pass either a profiles.id (post-consolidation) or a legacy
    // reserved_profiles.id — we handle both for back-compat via the
    // legacy_reserved_profile_id column written by migration 20260610100016.
    let profileRow: { id: string; x_handle: string | null; ai_research: any; ai_updated_at: string | null } | null = null;

    const { data: directProfile, error: directError } = await supabase
      .from("profiles")
      .select("id, x_handle, ai_research, ai_updated_at")
      .eq("id", profileId)
      .maybeSingle();

    if (!directError && directProfile) {
      profileRow = directProfile;
    } else {
      // profileId may be a legacy reserved_profiles.id (pre-consolidation callers).
      // The reserved_profiles table was dropped in 20260610100016; the id mapping
      // was preserved in profiles.legacy_reserved_profile_id. Look up by that column.
      const { data: bridgedProfile, error: bridgedError } = await supabase
        .from("profiles")
        .select("id, x_handle, ai_research, ai_updated_at")
        .eq("legacy_reserved_profile_id", profileId)
        .maybeSingle();

      if (bridgedError || !bridgedProfile) {
        console.error("Error resolving profile via legacy_reserved_profile_id:", bridgedError);
        return res.status(404).json(
          errorResponse("Profile not found")
        );
      }

      profileRow = bridgedProfile;
    }

    // Determine if we need to fetch new research info
    const now = new Date();
    const needsResearchUpdate =
      !profileRow.ai_research ||
      !profileRow.ai_updated_at ||
      new Date(profileRow.ai_updated_at).getTime() + 24 * 60 * 60 * 1000 < now.getTime();

    const xHandle = profileRow.x_handle?.replace("@", "");

    if (!needsResearchUpdate && profileRow.ai_research) {
      // Return existing research if it's still fresh
      return res.status(200).json(
        successResponse({
          research: profileRow.ai_research,
          updated_at: profileRow.ai_updated_at,
          is_fresh: true,
        })
      );
    }

    if (!xHandle) {
      return res.status(404).json(
        errorResponse("Profile doesn't have an associated X handle for research")
      );
    }

    // Fetch new research info
    const researchData = await fetchResearchInfo(xHandle);

    if (!researchData) {
      return res.status(500).json(
        errorResponse("Failed to fetch research information")
      );
    }

    // Ensure we have proper JSON for JSONB column
    let researchInfo = researchData;
    if (typeof researchData === "string") {
      try {
        researchInfo = JSON.parse(researchData);
      } catch (e) {
        console.error("Failed to parse researchInfo string to JSON:", e);
        // If parsing fails, wrap the string in an object
        researchInfo = { data: researchData };
      }
    }

    const updatePayload = {
      ai_research: researchInfo,
      ai_updated_at: now.toISOString()
    };

    // service-role: cache write-back targets unclaimed reserved profiles (RLS would reject anon)
    const { error: updateError } = await createBackendServiceRoleClient()
      .from("profiles")
      .update(updatePayload)
      .eq("id", profileRow.id);

    if (updateError) {
      console.error("Error updating profile with research:", updateError);
      // Still return the research even if the update fails
    }

    return res.status(200).json(
      successResponse({
        research: researchInfo,
        ai_updated_at: now.toISOString(),
        is_fresh: true,
      })
    );
  } catch (error) {
    console.error("Error fetching research data:", error);
    return res.status(500).json(
      errorResponse("Internal server error")
    );
  }
} 
