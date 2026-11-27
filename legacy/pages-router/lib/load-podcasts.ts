import { createBackendServiceRoleClient, createBackendSupabaseClient } from "@/services/backendAuthService";
import type { Podcast, PodcastBase, PodcastNomination } from "@/interfaces/podcast";
import { transformDbToPodcast } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * Load top podcasts for the carousel display
 */
export async function loadTopPodcasts(limit: number = 8) {
  try {
    const supabase = createBackendSupabaseClient();

    // Get podcasts ordered by spotify_rank (lower is better)
    const { data: podcastsData, error } = await supabase
      .from("podcasts")
      .select("*")
      .order("spotify_rank", { ascending: true, nullsFirst: false })
      .limit(limit);

    if (error) {
      console.error("Error fetching top podcasts:", error);
      return [];
    }

    if (!podcastsData || podcastsData.length === 0) {
      console.log("loadTopPodcasts: No podcasts found");
      return [];
    }

    // Transform database response to Podcast interface with proxied images
    const podcasts: Podcast[] = podcastsData.map((podcastData) => {
      const podcast = transformDbToPodcast(podcastData, true);
      return {
        ...podcast,
        image_url: imageUrlOr(podcast.image_url),
      };
    });

    return podcasts;
  } catch (error) {
    console.error("Error in loadTopPodcasts:", error);
    return [];
  }
}

/**
 * Load emerging podcasts (featured but with lower rankings).
 *
 * Returns each podcast with hydrated engagement metrics
 * (followers/nominations/votes) so the "Pods You May Enjoy" cards on
 * /podcasts don't render with stale 0 counts.
 */
export async function loadEmergingPodcasts(limit: number = 6): Promise<Podcast[]> {
  try {
    const supabase = createBackendSupabaseClient();

    // Get featured podcasts (featured_index > 0)
    const { data: podcastsData, error } = await supabase
      .from("podcasts")
      .select("*")
      .gt("featured_index", 0)
      .order("featured_index", { ascending: true })
      .limit(limit);

    if (error) {
      console.error("Error fetching emerging podcasts:", error);
      return [];
    }

    if (!podcastsData || podcastsData.length === 0) {
      return [];
    }

    const podcasts: Podcast[] = podcastsData.map((p) => transformDbToPodcast(p, true));

    // Hydrate engagement metrics in one RPC call.
    const podcastIds = podcasts.map((p) => p.id).filter(Boolean);
    const metricsMap = new Map<string, { followers_count: number; nominations_count: number; votes_count: number }>();

    if (podcastIds.length > 0) {
      // Service role: every signature counts (private ones counted, never named).
      const { data: metricsData, error: metricsError } = await createBackendServiceRoleClient().rpc(
        "get_podcast_engagement_metrics",
        { p_podcast_ids: podcastIds },
      );

      if (metricsError) {
        console.error("Error fetching engagement metrics for emerging podcasts:", metricsError);
      } else if (metricsData) {
        const metrics = typeof metricsData === "string" ? JSON.parse(metricsData) : metricsData;
        if (Array.isArray(metrics)) {
          metrics.forEach((m: any) => {
            metricsMap.set(m.podcast_id, {
              followers_count: m.followers_count || 0,
              nominations_count: m.nominations_count || 0,
              votes_count: m.votes_count || 0,
            });
          });
        }
      }
    }

    return podcasts.map((podcast) => {
      const metrics = metricsMap.get(podcast.id);
      return {
        ...podcast,
        image_url: imageUrlOr(podcast.image_url),
        followers_count: metrics?.followers_count ?? podcast.followers_count ?? 0,
        nominations_count: metrics?.nominations_count ?? podcast.nominations_count ?? 0,
        votes_count: metrics?.votes_count ?? podcast.votes_count ?? 0,
      };
    });
  } catch (error) {
    console.error("Error in loadEmergingPodcasts:", error);
    return [];
  }
}

/**
 * Load trending podcasts (highest activity by votes/nominations in a time period)
 * @param limit - Number of podcasts to return
 * @param days - Number of days to look back for votes (null for all time)
 */
export async function loadTrendingPodcasts(limit: number = 5, days: number | null = null): Promise<Podcast[]> {
  try {
    // Service role: both RPCs only count, and every signature counts (private ones counted, never named).
    const supabase = createBackendServiceRoleClient();

    // Get top podcasts by nomination votes using the RPC function
    // Group by podcast only to get aggregated vote counts per podcast
    const { data: nominationData, error: nominationError } = await supabase
      .rpc("get_podcast_nomination_votes", {
        p_group_by_x_handle: false,
        p_group_by_voter: false,
        p_nominations_per_page: limit,
        p_include_nominee: false,
        p_include_voter: false,
        p_include_votes: false,
        p_days: days,
      });

    if (nominationError) {
      console.error("Error fetching trending podcasts:", nominationError);
      return [];
    }

    if (!nominationData || nominationData.length === 0) {
      return [];
    }

    // Extract podcast IDs for engagement metrics
    const podcastIds = nominationData
      .filter((item: PodcastNomination) => item.podcast_id)
      .map((item: PodcastNomination) => item.podcast_id);

    // Get engagement metrics for these podcasts
    let metricsMap = new Map<string, { followers_count: number; nominations_count: number; votes_count: number }>();

    if (podcastIds.length > 0) {
      const { data: metricsData, error: metricsError } = await supabase
        .rpc("get_podcast_engagement_metrics", {
          p_podcast_ids: podcastIds,
        });

      if (metricsError) {
        console.error("Error fetching engagement metrics:", metricsError);
        // Continue without metrics, not a critical failure
      } else if (metricsData) {
        // Parse metrics data (returns JSON array)
        const metrics = typeof metricsData === "string" ? JSON.parse(metricsData) : metricsData;
        if (Array.isArray(metrics)) {
          metrics.forEach((m: any) => {
            metricsMap.set(m.podcast_id, {
              followers_count: m.followers_count || 0,
              nominations_count: m.nominations_count || 0,
              votes_count: m.votes_count || 0,
            });
          });
        }
      }
    }

    // Transform the nomination data to podcasts with metrics
    const podcasts: Podcast[] = nominationData
      .filter((item: PodcastNomination) => item.podcast && item.podcast_id)
      .map((item: PodcastNomination) => {
        const podcast: PodcastBase | undefined = item.podcast;
        const metrics = metricsMap.get(item.podcast_id);

        return {
          id: podcast?.id || item.podcast_id,
          name: podcast?.name || "",
          slug: podcast?.slug || "",
          description: podcast?.description || "",
          image_url: imageUrlOr(podcast?.image_url || ""),
          followers_count: metrics?.followers_count || 0,
          nominations_count: metrics?.nominations_count || 0,
          votes_count: metrics?.votes_count || 0,
          votes_count_period: Number(item.votes_count) || 0,
          period_days: days,
        } as Podcast;
      });

    return podcasts;
  } catch (error) {
    console.error("Error in loadTrendingPodcasts:", error);
    return [];
  }
}

// Pod of the Month slug configuration
// DEV: shawn-ryan-show-8d1e5f9a
// PRODUCTION: shawn-ryan-show-7940235c
const POD_OF_THE_MONTH_SLUG = process.env.NODE_ENV === "production"
  ? "shawn-ryan-show-7940235c"
  : "shawn-ryan-show-8d1e5f9a";

/**
 * Load a curated rotation of featured podcasts for the hero on /podcasts.
 *
 * Pulls the top `limit` podcasts by `featured_index`, then hydrates engagement
 * metrics so the hero card can render real nomination/vote counts.
 */
export async function loadFeaturedPodcasts(limit: number = 6): Promise<Podcast[]> {
  try {
    const supabase = createBackendSupabaseClient();

    const { data: podcastsData, error } = await supabase
      .from("podcasts")
      .select("*")
      .gt("featured_index", 0)
      .order("featured_index", { ascending: true })
      .limit(limit);

    if (error) {
      console.error("Error fetching featured podcasts:", error);
      return [];
    }

    if (!podcastsData || podcastsData.length === 0) return [];

    const podcasts: Podcast[] = podcastsData.map((p) => transformDbToPodcast(p, true));

    const podcastIds = podcasts.map((p) => p.id).filter(Boolean);
    const metricsMap = new Map<string, { followers_count: number; nominations_count: number; votes_count: number }>();

    if (podcastIds.length > 0) {
      const { data: metricsData, error: metricsError } = await supabase.rpc(
        "get_podcast_engagement_metrics",
        { p_podcast_ids: podcastIds },
      );
      if (metricsError) {
        console.error("Error fetching engagement metrics for featured podcasts:", metricsError);
      } else if (metricsData) {
        const metrics = typeof metricsData === "string" ? JSON.parse(metricsData) : metricsData;
        if (Array.isArray(metrics)) {
          metrics.forEach((m: any) => {
            metricsMap.set(m.podcast_id, {
              followers_count: m.followers_count || 0,
              nominations_count: m.nominations_count || 0,
              votes_count: m.votes_count || 0,
            });
          });
        }
      }
    }

    return podcasts.map((podcast) => {
      const metrics = metricsMap.get(podcast.id);
      return {
        ...podcast,
        image_url: imageUrlOr(podcast.image_url),
        followers_count: metrics?.followers_count ?? 0,
        nominations_count: metrics?.nominations_count ?? podcast.nominations_count ?? 0,
        votes_count: metrics?.votes_count ?? 0,
      };
    });
  } catch (error) {
    console.error("Error in loadFeaturedPodcasts:", error);
    return [];
  }
}

/**
 * Load editor's pick - a single featured podcast (Pod of the Month)
 */
export async function loadEditorsPick(): Promise<Podcast | null> {
  try {
    const supabase = createBackendSupabaseClient();

    // Get the Pod of the Month by slug
    const { data: podcastData, error } = await supabase
      .from("podcasts")
      .select("*")
      .eq("slug", POD_OF_THE_MONTH_SLUG)
      .single();

    if (error || !podcastData) {
      console.log("loadEditorsPick: Pod of the Month not found for slug:", POD_OF_THE_MONTH_SLUG);
      return null;
    }

    const podcast = transformDbToPodcast(podcastData, true);

    // Fetch engagement metrics (followers_count, nominations_count, votes_count) in a single call
    const { data: metricsData, error: metricsError } = await supabase.rpc(
      "get_podcast_engagement_metrics",
      { p_podcast_ids: [podcast.id] }
    );

    let followersCount = 0;
    let nominationsCount = 0;
    let votesCount = 0;

    if (metricsError) {
      console.error("Error fetching engagement metrics:", metricsError);
    } else if (metricsData) {
      const metrics = typeof metricsData === "string" ? JSON.parse(metricsData) : metricsData;
      if (Array.isArray(metrics) && metrics.length > 0) {
        followersCount = metrics[0].followers_count || 0;
        nominationsCount = metrics[0].nominations_count || 0;
        votesCount = metrics[0].votes_count || 0;
      }
    }

    return {
      ...podcast,
      image_url: imageUrlOr(podcast.image_url),
      followers_count: followersCount,
      nominations_count: nominationsCount,
      votes_count: votesCount,
    };
  } catch (error) {
    console.error("Error in loadEditorsPick:", error);
    return null;
  }
}

/**
 * Load a single podcast by slug for server-side rendering
 */
export async function loadPodcastBySlug(slug: string): Promise<Podcast | null> {
  try {
    const supabase = createBackendSupabaseClient();

    // Get podcast by slug
    const { data: podcastData, error: podcastError } = await supabase
      .from("podcasts")
      .select("*")
      .eq("slug", slug)
      .single();

    if (podcastError || !podcastData) {
      console.log("loadPodcastBySlug: Podcast not found for slug:", slug);
      return null;
    }

    // Transform the database response to match our Podcast interface
    const podcast = transformDbToPodcast(podcastData, true);

    // Proxy all image URLs
    const proxiedPodcast: Podcast = {
      ...podcast,
      image_url: imageUrlOr(podcast.image_url),
    };

    return proxiedPodcast;
  } catch (error) {
    console.error("Error in loadPodcastBySlug:", error);
    return null;
  }
} 
