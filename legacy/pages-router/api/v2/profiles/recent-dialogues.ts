// DEPRECATED (architecture v2, 2026-10-12): no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import { NextApiRequest, NextApiResponse } from "next";
import { fetchRecentDialogues } from "@/utils/aiClient";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { RecentDialoguesQuerySchema } from "@/schemas/profile";
import { formatTwitterHandle } from "@/utils/utils";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed",
      data: null
    });
  }

  try {
    const validationResult = RecentDialoguesQuerySchema.safeParse(req.query);
    
    if (!validationResult.success) {
      return res.status(400).json({
        success: false,
        error: validationResult.error.errors.map(err => err.message).join(", "),
        data: null
      });
    }

    const { x_handle: rawXHandle, first_name, last_name } = validationResult.data;
    // profiles.x_handle is @-prefixed lowercase (canonical form).
    const x_handle = formatTwitterHandle(rawXHandle);
    if (!x_handle) {
      return res.status(400).json({
        success: false,
        error: "Invalid x_handle",
        data: null
      });
    }
    
    // Construct full name from available parts
    const fullName = [first_name, last_name].filter(Boolean).join(" ").trim();
    
    // This should never happen due to schema validation, but adding for type safety
    if (!fullName) {
      return res.status(400).json({
        success: false,
        error: "Invalid name parameters",
        data: null
      });
    }
    
    // Create Supabase client
    const supabase = createBackendSupabaseClient();
    
    // Check if x_handle exists in profiles table (reserved speakers are profile_type='reserved')
    const { data: profile, error: fetchError } = await supabase
      .from("profiles")
      .select("id, x_handle, ai_research, ai_updated_at")
      .eq("x_handle", x_handle)
      .maybeSingle();

    if (fetchError || !profile) {
      return res.status(404).json({
        success: false,
        error: "Profile not found",
        data: null
      });
    }

    // Check if ai_updated_at is more than 7 days old
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const aiUpdatedAt = profile.ai_updated_at ? new Date(profile.ai_updated_at) : null;
    const isDataStale = !aiUpdatedAt || aiUpdatedAt < sevenDaysAgo;

    let currentResearch = profile.ai_research;

    // If data is stale, fetch new dialogues and update the profiles table
    if (isDataStale) {
      try {
        // Fetch new recent dialogues using AI
        const newDialogues = await fetchRecentDialogues(x_handle!, fullName as string);

        // service-role: cache write-back targets unclaimed reserved profiles (RLS would reject anon)
        const { error: updateError } = await createBackendServiceRoleClient()
          .from("profiles")
          .update({
            ai_research: {
              dialogues: newDialogues
            },
            ai_updated_at: new Date().toISOString()
          })
          .eq("id", profile.id);

        if (updateError) {
          console.error("Error updating profile:", updateError);
          // Still return existing data if update fails
        } else {
          currentResearch = { dialogues: newDialogues };
        }
      } catch (fetchError) {
        console.error("Error fetching new dialogues:", fetchError);
        // Continue with existing data if fetch fails
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        dialogues: currentResearch?.dialogues,
        ai_updated_at: isDataStale ? new Date().toISOString() : profile.ai_updated_at,
        is_fresh: isDataStale
      }
    });

  } catch (error) {
    console.error("Error fetching recent dialogues:", error);
    
    return res.status(500).json({
      success: false,
      error: "Internal server error while fetching recent dialogues",
      data: null
    });
  }
} 
