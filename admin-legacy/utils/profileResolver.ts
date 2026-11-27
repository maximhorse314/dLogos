import { ApifyService } from "@/services/apify";
import { formatTwitterHandle, extractNameFromXHandle } from "@/utils/utils";
import { retryWithBackoff } from "@/utils/asyncQueue";
import { storeXPhoto } from "@/services/profilePhotoService";

/**
 * Get or create a user profile from an X handle.
 *
 * Flow:
 * 1. Check if exists in profiles table (by @lowercase x_handle)
 * 2. If not, scrape from Apify
 * 3. Insert into profiles with profile_type='reserved', node_type='kol'|'fan'
 * 4. Return the normalized x_handle and profile ID (profiles.id)
 *
 * reserved_profiles is FROZEN as of the profiles-consolidation PR.
 * All writes go directly to profiles.
 */
export async function getOrCreateProfile(
  xHandle: string,
  supabase: any,
  apifyService: ApifyService
): Promise<{ handle: string; id: string }> {
  const normalizedHandle = formatTwitterHandle(xHandle) ?? xHandle;

  // Check if profile exists in profiles table
  const { data: existingProfile, error: profileError } = await supabase
    .from("profiles")
    .select("id, x_handle")
    .eq("x_handle", normalizedHandle)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Failed to check profiles: ${profileError.message}`);
  }

  if (existingProfile) {
    return { handle: normalizedHandle, id: existingProfile.id };
  }

  // Not found — scrape from Apify
  const cleanHandle = extractNameFromXHandle(normalizedHandle);
  const apifyData = await retryWithBackoff(
    () => apifyService.getUserProfile(cleanHandle),
    {
      maxRetries: 2,
      initialDelayMs: 5000,
      maxDelayMs: 30000,
      isRetryable: (error: unknown) => {
        const msg = (error as Error)?.message || "";
        return msg.includes("memory limit") || msg.includes("timeout") || msg.includes("ECONNRESET");
      },
      onRetry: (attempt, error, delayMs) => {
        console.warn(`[Apify] Retry attempt ${attempt} for profile ${cleanHandle}, waiting ${delayMs}ms:`, (error as Error).message);
      },
    }
  );

  if (!apifyData || apifyData.status !== "active" || !apifyData.id) {
    throw new Error(`Failed to scrape profile: ${normalizedHandle}`);
  }

  // Determine node_type based on follower count
  const followerCount = apifyData.sub_count || 0;
  const nodeType = followerCount >= 10000 ? "kol" : "fan";

  // Insert directly into profiles (reserved_profiles is frozen)
  const { data: newProfile, error: createProfileError } = await supabase
    .from("profiles")
    .insert({
      x_handle: normalizedHandle,
      username: cleanHandle,
      first_name: apifyData.name?.split(" ")[0] || null,
      last_name: apifyData.name?.split(" ").slice(1).join(" ") || null,
      image_url: await storeXPhoto(apifyData.avatar?.replace("_normal", "") || null),
      bio: apifyData.desc || null,
      x_follower_count: followerCount,
      profile_type: "reserved",
      node_type: nodeType,
    })
    .select("id")
    .single();

  if (createProfileError) {
    throw new Error(`Failed to create profile: ${createProfileError.message}`);
  }

  return { handle: normalizedHandle, id: newProfile.id };
}
