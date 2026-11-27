// DEPRECATED (architecture v2, 2026-10-13): no caller left but the deprecated services/podcastService.ts. Do not use; deleted in its own PR. See docs/features/api/route-ledger.md.
import { Podcast, PodcastEpisode } from "@/interfaces/podcast";

// Internal type for podcast data from external providers (before ID/slug generation)
export interface ExternalPodcast extends Omit<Podcast, "id" | "slug"> {
  // external_id: string; // The ID from the external provider
  // source: string; // Which provider this came from (e.g., "taddy", "podchaser")
}

export interface ExternalPodcastEpisode extends Omit<PodcastEpisode, "id" | "podcast_id" | "created_at" | "updated_at"> {
  // external_id: string; // The ID from the external provider
  // source: string; // Which provider this came from (e.g., "taddy", "podchaser")
}

// Common interfaces for all podcast providers
export interface PodcastSearchParams {
  search?: string;
  category?: string;
  page?: number;
  limit?: number;
  sortBy?: "popularity" | "recent" | "alphabetical";
  country?: string;
}

export interface PodcastSearchResult {
  podcasts: ExternalPodcast[];
  total?: number;
  hasMore?: boolean;
}

export interface EpisodeSearchParams {
  podcastId: string;
  page?: number;
  limit?: number;
}

// Base interface for podcast providers
export interface PodcastProvider {
  name: string;
  searchPodcasts(params: PodcastSearchParams): Promise<PodcastSearchResult>;
  getTopPodcasts(params: Omit<PodcastSearchParams, "search">): Promise<PodcastSearchResult>;
  // getPodcastById(id: string): Promise<ExternalPodcast>;
  getEpisodes(params: EpisodeSearchParams): Promise<ExternalPodcastEpisode[]>;
  isAvailable(): boolean;
}

// Export provider implementations
export { TaddyPodcastProvider } from "./taddyProvider";
export { PodchaserPodcastProvider } from "./podchaserProvider";
// export { ApplePodcastsProvider } from "./appleProvider";
// export { DatabasePodcastProvider } from "./databaseProvider"; 
