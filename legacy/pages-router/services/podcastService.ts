// DEPRECATED (architecture v2, 2026-10-13): no caller left. Do not use; deleted in its own PR. See docs/features/api/route-ledger.md.
import { Podcast, PodcastEpisode } from "@/interfaces/podcast";
import { 
  PodcastProvider, 
  PodcastSearchParams, 
  PodcastSearchResult, 
  EpisodeSearchParams,
  // TaddyPodcastProvider,
  PodchaserPodcastProvider,
  // ApplePodcastsProvider,
} from "./podcastProviders";

// Main Podcast Service - Orchestrates external providers only
class PodcastService {
  private static instance: PodcastService;
  private providers: Map<string, PodcastProvider> = new Map();

  private constructor() {
    // Register external providers only - using Podchaser only for now
    // this.providers.set("taddy", new TaddyPodcastProvider());
    this.providers.set("podchaser", new PodchaserPodcastProvider());
    // this.providers.set("apple", new ApplePodcastsProvider());
  }

  public static getInstance(): PodcastService {
    if (!PodcastService.instance) {
      PodcastService.instance = new PodcastService();
    }
    return PodcastService.instance;
  }

  private getAvailableProviders(): PodcastProvider[] {
    return Array.from(this.providers.values()).filter(provider => provider.isAvailable());
  }

  private getProviderByName(name: string): PodcastProvider | null {
    return this.providers.get(name) || null;
  }

  // Search podcasts using external providers
  async searchPodcasts(params: PodcastSearchParams): Promise<PodcastSearchResult> {
    try {
      // Try external providers in priority order
      const availableProviders = this.getAvailableProviders();
      
      for (const provider of availableProviders) {
        try {
          const result = await provider.searchPodcasts(params);
          if (result.podcasts.length > 0) {
            return result;
          }
        } catch (error) {
          console.error(`Error searching with provider ${provider.name}:`, error);
          continue;
        }
      }

      // Return empty result if no providers found results
      return { podcasts: [], total: 0, hasMore: false };
    } catch (error) {
      console.error("Error in search:", error);
      throw error;
    }
  }

  // Get top/popular podcasts using external providers
  async getTopPodcasts(params: Omit<PodcastSearchParams, "search">): Promise<PodcastSearchResult> {
    try {
      // Try external providers
      const availableProviders = this.getAvailableProviders();
      
      for (const provider of availableProviders) {
        try {
          const result = await provider.getTopPodcasts(params);
          if (result.podcasts.length > 0) {
            return result;
          }
        } catch (error) {
          console.error(`Error getting top podcasts with provider ${provider.name}:`, error);
          continue;
        }
      }

      // Return empty result if no providers found results
      return { podcasts: [], total: 0, hasMore: false };
    } catch (error) {
      console.error("Error getting top podcasts:", error);
      throw error;
    }
  }

  async getEpisodes(params: EpisodeSearchParams): Promise<PodcastEpisode[]> {
    try {
      // Try to fetch from external providers
      const availableProviders = this.getAvailableProviders();
      
      for (const provider of availableProviders) {
        try {
          const episodes = await provider.getEpisodes(params);
          if (episodes.length > 0) {
            // Convert ExternalPodcastEpisode to PodcastEpisode
            return episodes.map(episode => ({
              id: `${provider.name}-${episode.name}-${Date.now()}`, // Generate temporary ID
              podcast_id: params.podcastId,
              ...episode,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            }));
          }
        } catch (error) {
          console.error(`Error getting episodes with provider ${provider.name}:`, error);
          continue;
        }
      }

      return [];
    } catch (error) {
      console.error("Error getting episodes:", error);
      throw error;
    }
  }

  // Utility methods
  getProviderStatus(): Record<string, boolean> {
    const status: Record<string, boolean> = {};
    this.providers.forEach((provider, name) => {
      status[name] = provider.isAvailable();
    });
    return status;
  }

  // Add a new provider dynamically
  addProvider(name: string, provider: PodcastProvider): void {
    this.providers.set(name, provider);
  }

  // Remove a provider
  removeProvider(name: string): boolean {
    return this.providers.delete(name);
  }
}

// Export the singleton instance
export const podcastService = PodcastService.getInstance();

// Export types for convenience
export type {
  PodcastSearchParams,
  PodcastSearchResult,
  EpisodeSearchParams,
  PodcastProvider,
}; 
