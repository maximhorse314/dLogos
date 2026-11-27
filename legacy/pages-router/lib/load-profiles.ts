import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { PublicProfile, Profile } from "@/interfaces/petition";
import { PodcastNomination } from "@/interfaces/podcast";
import { getAvatarImageUrl, determineNodeType, formatTwitterHandle } from "@/utils/utils";
import { FanActivityData, KOLActivityData } from "@/interfaces/profile";
import { NODE_TYPE_KOL } from "@/constants";
import { resolveProfileViewKind } from "@/lib/profile/viewOverride";
import { listHostedPodcasts } from "@/services/podcastHosts";

/**
 * Load profile and activity data for server-side rendering
 * This is optimized for SSR and getStaticProps
 */
export async function loadProfileWithActivity(username: string): Promise<{
  profile: Profile | null;
  totalPledgeAmount: number;
  totalPodcastsCount: number;
  totalVotesCount: number;
  podNominations: PodcastNomination[];
}> {
  try {
    const supabase = createBackendSupabaseClient();

    if (!username || typeof username !== "string") {
      return { profile: null, totalPledgeAmount: 0, totalPodcastsCount: 0, totalVotesCount: 0, podNominations: [] };
    }

    username = username.toLowerCase();
    const cleanUsername = username.startsWith("@") ? username.substring(1) : username;

    // First, try to find the profile by username in profiles table
    let { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("username", cleanUsername)
      .single();

    // If not found by username, try by x_handle (canonical @-prefixed lowercase)
    if (profileError || !profile) {
      const xHandleSearch = formatTwitterHandle(cleanUsername);
      if (xHandleSearch) {
        const { data: byHandle } = await supabase
          .from("profiles")
          .select("*")
          .eq("x_handle", xHandleSearch)
          .maybeSingle();
        if (byHandle) {
          profile = byHandle;
          profileError = null;
        }
      }
    }

    // If still not found, try by slug
    if (profileError || !profile) {
      const { data: bySlug } = await supabase
        .from("profiles")
        .select("*")
        .eq("slug", cleanUsername)
        .maybeSingle();
      if (bySlug) {
        profile = bySlug;
        profileError = null;
      }
    }

    if (profileError || !profile) {
      return { profile: null, totalPledgeAmount: 0, totalPodcastsCount: 0, totalVotesCount: 0, podNominations: [] };
    }

    // Compute node_type if not already stored
    if (!profile.node_type) {
      profile.node_type = determineNodeType(profile.x_follower_count);
    }
    profile.is_registered = Boolean(profile.supabase_user_id || profile.dynamic_user_id);

    try {
      profile.hosted_podcasts = await listHostedPodcasts(supabase, profile.id);
    } catch (error) {
      console.error("[load-profiles] hosted podcasts failed:", error);
      profile.hosted_podcasts = [];
    }

    // Decide the view ONCE, up front — page_config.view_override (already on
    // `profile` from the select("*") above, no extra query) takes precedence
    // over node_type. This is also what makes the branch below correctly skip
    // its RPCs for a profile forced to the fan view even when its node_type/
    // follower count would otherwise say kol, and run them for one forced the
    // other way.
    const isKOL = resolveProfileViewKind(profile) === NODE_TYPE_KOL;

    if (isKOL) {
      // Load KOL activity data from nomination_signatures (the canonical
      // votes table). get_user_activity_metrics still reads the deprecated
      // podcast_nomination_votes, so we query nomination_signatures directly
      // via the already-updated get_podcast_nomination_votes_count RPC.
      let totalPledgeAmount: number = 0;
      let totalPodcastsCount: number = 0;
      let totalVotesCount: number = 0;
      let podNominations: PodcastNomination[] = [];

      try {
        // Count distinct podcasts this x_handle is nominated for
        const { data: podcastsData } = await supabase
          .rpc("get_podcast_nomination_votes_count", {
            p_podcast_id: null,
            p_x_handle: profile.x_handle,
            p_voter_id: null,
            p_distinct_podcast: true,
            p_distinct_x_handle: false,
            p_distinct_voter: false,
            p_days: null,
          });
        if (podcastsData !== null && podcastsData !== undefined) {
          totalPodcastsCount = Number(podcastsData) || 0;
        }

        // Count total votes (all rows)
        const { data: votesData } = await supabase
          .rpc("get_podcast_nomination_votes_count", {
            p_podcast_id: null,
            p_x_handle: profile.x_handle,
            p_voter_id: null,
            p_distinct_podcast: false,
            p_distinct_x_handle: false,
            p_distinct_voter: false,
            p_days: null,
          });
        if (votesData !== null && votesData !== undefined) {
          totalVotesCount = Number(votesData) || 0;
        }
      } catch (error) {
        console.error("Error loading KOL metrics:", error);
      }

      try {
        const { data: podNominationsData } = await supabase
          .rpc("get_podcast_nomination_votes", {
            p_x_handle: profile.x_handle,
            p_group_by_voter: false,
            p_nominations_per_page: 5,
            p_include_nominee: false,
            p_include_votes: false,
          });

        if (podNominationsData && Array.isArray(podNominationsData)) {
          podNominations = podNominationsData as PodcastNomination[];
        }
      } catch (error) {
        console.error("Error loading nominated podcasts:", error);
      }

      return { profile, totalPledgeAmount, totalPodcastsCount, totalVotesCount, podNominations };
    } else {   

      return { profile, totalPledgeAmount: 0, totalPodcastsCount: 0, totalVotesCount: 0, podNominations: [] };
    }
  } catch (error) {
    console.error("Error in loadProfileWithActivity:", error);
    return { profile: null, totalPledgeAmount: 0, totalPodcastsCount: 0, totalVotesCount: 0, podNominations: [] };
  }
}

/**
 * Load public profile by username, x_handle, or slug from the profiles table.
 * Petitions the account has proposed and nominated in are included.
 */
export async function loadPublicProfileByUsernameOrXHandle(username: string): Promise<PublicProfile | null> {
  try {
    const supabase = createBackendSupabaseClient();

    if (!username || typeof username !== "string") {
      return null;
    }

    username = username.toLowerCase();

    const cleanUsername = username.startsWith("@") ? username.substring(1) : username;

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select(`
        id, 
        first_name, 
        last_name, 
        x_handle, 
        bio,
        image_url, 
        website, 
        created_at,
        updated_at,
        supabase_user_id,
        is_public, 
        username,
        research,
        node_type
      `)
      .or(`username.eq.${cleanUsername},x_handle.eq.@${cleanUsername}`)
      .eq("is_public", true)
      .maybeSingle();

    if (profileError) {
      console.error("Error fetching profile by username and X handle:", profileError);
      return null;
    }

    if (!profile) {
      // Profile not found by username/x_handle — try by slug
      const { data: profileBySlug, error: slugError } = await supabase
        .from("profiles")
        .select(`
          id,
          first_name,
          last_name,
          x_handle,
          bio,
          image_url,
          created_at,
          updated_at,
          ai_research,
          ai_updated_at,
          x_follower_count,
          node_type,
          supabase_user_id,
          is_public,
          username,
          research,
          slug
        `)
        .eq("slug", cleanUsername)
        .eq("is_public", true)
        .maybeSingle();

      if (slugError) {
        console.error("Error fetching profile by slug:", slugError);
        return null;
      }

      if (!profileBySlug) {
        console.error("Profile not found in profiles table");
        return null;
      }

      // Return profile with appropriate structure for unclaimed speakers
      return {
        ...profileBySlug,
        is_public: true,
        username: profileBySlug.username ?? cleanUsername,
        supabase_user_id: profileBySlug.supabase_user_id ?? "",
        website: "",
        petitions: { proposed: [], nominated_in: [] },
        can_claim: !profileBySlug.supabase_user_id,
        node_type: profileBySlug.node_type ?? determineNodeType(profileBySlug.x_follower_count),
      };
    }

    // Fetch petitions this user has proposed
    const { data: proposedPetitions, error: proposedError } = await supabase
      .from("petitions")
      .select(`
        id,
        title,
        hook,
        image_url,
        current_amount,
        goal_amount,
        status,
        created_at
      `)
      .eq("creator_id", profile.id)
      .is("deleted_at", null)  // Only include non-deleted petitions
      .order("created_at", { ascending: false });

    if (proposedError) {
      console.error("Error fetching proposed petitions:", proposedError);
    }

    // Fetch petitions where this user is a speaker (nominated in)
    const { data: nominatedPetitions, error: speakersError } = await supabase
      .from("petition_speakers")
      .select(`
        petition_id,
        petition:petition_id(
          id,
          title,
          hook,
          image_url,
          current_amount,
          goal_amount,
          status,
          created_at,
          creator_id
        )
      `)
      .eq("profile_id", profile.id);

    if (speakersError) {
      console.error("Error fetching petitions as speaker:", speakersError);
    }

    const profileResponse: PublicProfile = {
      ...profile,
      image_url: getAvatarImageUrl(profile.image_url) ?? undefined,
      petitions: {
        proposed: proposedPetitions || [],
        nominated_in: nominatedPetitions || []
      },
      can_claim: false,
    };

    return profileResponse;
  } catch (error) {
    console.error("Error in loadPublicProfile:", error);
    return null;
  }
}

/**
 * Load profile by x handle
 */
export async function loadProfileByXHandle(xHandle: string): Promise<Profile | null> {
  try {
    const supabase = createBackendSupabaseClient();

    if (!xHandle || typeof xHandle !== "string") {
      return null;
    }

    xHandle = xHandle.toLowerCase();

    const cleanXHandle = xHandle.startsWith("@") ? xHandle : `@${xHandle}`;

    let { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select(`
        id, 
        first_name, 
        last_name, 
        x_handle, 
        bio,
        image_url, 
        website, 
        created_at,
        updated_at,
        supabase_user_id,
        is_public, 
        username,
        node_type
      `)
      .eq("x_handle", cleanXHandle)
      .maybeSingle();

    if (profileError) {
      console.error("Error fetching profile by X handle:", profileError);
      return null;
    }

    if (!profile) {
      console.log("Profile not found in profiles table by x_handle");
      return null;
    }
    
    return {
      ...profile,
      image_url: getAvatarImageUrl(profile.image_url) ?? undefined,
    };
  } catch (error) {
    console.error("Error in loadPublicProfile:", error);
    return null;
  }
}
