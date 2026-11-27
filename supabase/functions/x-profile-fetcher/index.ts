import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { ApifyClient } from "apify-client";
import { createClient } from "@supabase/supabase-js";

declare const Deno: any;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface RequestBody {
  x_handle: string;
  profile_id: string;
}

interface ApifyXProfile {
  name?: string;
  desc?: string;
  avatar?: string;
  sub_count?: number;
}

/**
 * Converts a Twitter avatar URL to its high-resolution version by removing '_normal'
 * 
 * Twitter provides profile images with '_normal' in the URL for thumbnails.
 * Removing this part gives us the full-resolution image.
 * 
 * @param url - The original Twitter avatar URL
 * @returns The high-resolution version of the URL
 */
export const getHighResTwitterAvatar = (url: string): string => {
  if (url && url.includes("_normal.")) {
    return url.replace("_normal.", ".");
  }
  return url;
};

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // Initialize Supabase client with service role key
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { x_handle, profile_id }: RequestBody = await req.json();

    if (!x_handle || !profile_id) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Missing required fields: x_handle and profile_id"
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Clean the X handle (remove @ symbol for Apify)
    const cleanUsername = x_handle.replace(/^@/, "");

    // Check if we already have scraped data for this handle on a profile
    const { data: existingScraped } = await supabaseClient
      .from("profiles")
      .select("id, x_follower_count")
      .eq("x_handle", x_handle)
      .gt("x_follower_count", 0)
      .maybeSingle();

    if (existingScraped) {
      await supabaseClient.rpc("update_profile_from_x_data", {
        p_profile_id: profile_id,
        p_x_handle: x_handle,
        p_follower_count: existingScraped.x_follower_count || 0,
      });

      return new Response(
        JSON.stringify({
          success: true,
          data: { message: "Profile updated from existing scraped profile data" },
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Initialize Apify client
    const apifyToken = Deno.env.get("APIFY_API_TOKEN");
    if (!apifyToken) {
      throw new Error("APIFY_API_TOKEN environment variable is not set");
    }

    const apifyClient = new ApifyClient({
      token: apifyToken,
    });

    let datasetId: string | null = null;

    try {
      // Fetch profile data using ApifyClient with timeout
      const run = await apifyClient.actor("danek/twitter-profile").call(
        {
          usernames: [cleanUsername],
        },
        {
          waitSecs: 60, // Wait up to 60 seconds for the run to finish
        }
      );

      datasetId = run.defaultDatasetId;
      const { items } = await apifyClient.dataset(datasetId).listItems();

      if (items.length === 0 || items[0].status !== "active") {
        throw new Error("Profile not found or inactive");
      }

      const profileData: ApifyXProfile = items[0] as ApifyXProfile;

      // Persist scraped data onto the profile row (fill-empty-only for
      // user-editable fields; never clobber what a user typed).
      const { data: targetProfile } = await supabaseClient
        .from("profiles")
        .select("id, first_name, last_name, bio, image_url")
        .eq("id", profile_id)
        .single();

      const scrapedUpdate: Record<string, unknown> = {
        x_follower_count: profileData.sub_count || 0,
      };
      if (targetProfile && !targetProfile.first_name && !targetProfile.last_name) {
        scrapedUpdate.first_name = profileData.name?.split(" ")[0] || null;
        scrapedUpdate.last_name = profileData.name?.split(" ").slice(1).join(" ") || null;
      }
      if (targetProfile && !targetProfile.bio) scrapedUpdate.bio = profileData.desc || null;
      if (targetProfile && !targetProfile.image_url) {
        scrapedUpdate.image_url = getHighResTwitterAvatar(profileData.avatar || "");
      }

      const { error: updateError } = await supabaseClient
        .from("profiles")
        .update(scrapedUpdate)
        .eq("id", profile_id);
      if (updateError) {
        console.error("Error updating profile with scraped data:", updateError);
      }

      // Update the main profiles table with follower count and node type
      await supabaseClient.rpc("update_profile_from_x_data", {
        p_profile_id: profile_id,
        p_x_handle: x_handle,
        p_follower_count: profileData.sub_count || 0
      });

      return new Response(
        JSON.stringify({
          success: true,
          data: {
            message: "Profile fetched and updated successfully",
            follower_count: profileData.sub_count || 0,
            node_type: (profileData.sub_count || 0) >= 10000 ? "kol" : "fan"
          }
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    } finally {
      // Clean up dataset to free memory
      if (datasetId) {
        try {
          await apifyClient.dataset(datasetId).delete();
          console.log(`Cleaned up dataset ${datasetId} for @${cleanUsername}`);
        } catch (cleanupError) {
          console.warn(`Failed to cleanup dataset ${datasetId}:`, cleanupError);
        }
      }
    }

  } catch (error) {
    console.error("Error in x-profile-fetcher:", error);
    
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message || "Internal server error"
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
}); 
