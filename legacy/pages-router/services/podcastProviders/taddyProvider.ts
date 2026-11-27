import { Podcast, PodcastEpisode } from "@/interfaces/podcast";
import { 
  PodcastProvider, 
  PodcastSearchParams, 
  PodcastSearchResult, 
  EpisodeSearchParams, 
  ExternalPodcast,
  ExternalPodcastEpisode
} from "./index";

export class TaddyPodcastProvider implements PodcastProvider {
  name = "taddy";
  private apiUrl = "https://api.taddy.org";
  private userId: string;
  private apiKey: string;

  constructor() {
    this.userId = process.env.TADDY_USER_ID || "";
    this.apiKey = process.env.TADDY_API_KEY || "";
  }

  isAvailable(): boolean {
    return !!(this.userId && this.apiKey);
  }

  private async queryTaddy(query: string, variables?: Record<string, any>) {
    if (!this.isAvailable()) {
      throw new Error("Taddy API credentials not configured");
    }

    try {
      const response = await fetch(this.apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-USER-ID": this.userId,
          "X-API-KEY": this.apiKey,
        },
        body: JSON.stringify({
          query,
          variables,
        }),
      });

      const result = await response.json();

      if (result.errors) {
        console.error("Taddy API errors:", result.errors);
        throw new Error(result.errors[0].message || "Failed to query Taddy API");
      }

      return result.data;
    } catch (error) {
      console.error("Taddy API request failed:", error);
      throw error;
    }
  }

  private extractPopularityRank(rank?: string): number | null {
    if (!rank || !rank.match(/^TOP_[0-9]+$/)) {
      return null;
    }
    const match = rank.match(/TOP_([0-9]+)/);
    return match ? parseInt(match[1], 10) : null;
  }

  private transformTaddyToDatabase(podcast: any): ExternalPodcast {
    const {
      uuid,
      name,
      description,
      imageUrl,
      totalEpisodesCount,
      itunesId,
      itunesInfo,
    } = podcast;

    return {
      name,
      description,
      image_url: itunesInfo?.baseArtworkUrlOf || imageUrl,
      total_episodes_count: totalEpisodesCount || 0,
      itunes_id: itunesId ? parseInt(itunesId, 10) : undefined,
    };
  }

  async searchPodcasts(params: PodcastSearchParams): Promise<PodcastSearchResult> {
    const { search, page = 1, limit = 20 } = params;

    if (!search) {
      throw new Error("Search term is required for Taddy search");
    }

    const searchQuery = `
      query SearchPodcasts($term: String!, $limitPerPage: Int!, $page: Int!) {
        search(
          term: $term
          filterForTypes: PODCASTSERIES            
          limitPerPage: $limitPerPage
          page: $page
          matchBy: MOST_TERMS
          sortBy: POPULARITY
          filterForCountries: UNITED_STATES_OF_AMERICA
        ) {
          searchId
          podcastSeries {
            uuid
            name
            description
            imageUrl
            totalEpisodesCount
            itunesId
            genres
            hash
            childrenHash
            popularityRank
            itunesInfo {
              uuid
              baseArtworkUrlOf(size: 640)
            }
          }
        }
      }
    `;

    const data = await this.queryTaddy(searchQuery, {
      term: search,
      limitPerPage: limit,
      page: page,
    });

    const podcasts: ExternalPodcast[] = data.search.podcastSeries.map((podcast: any) => {
      const transformed = this.transformTaddyToDatabase(podcast);
      return {
        name: transformed.name,
        description: transformed.description,
        image_url: transformed.image_url,
        total_episodes_count: transformed.total_episodes_count,
        itunes_id: transformed.itunes_id,
      };
    });

    return {
      podcasts,
      total: podcasts.length,
      hasMore: podcasts.length === limit,
    };
  }

  async getTopPodcasts(params: Omit<PodcastSearchParams, "search">): Promise<PodcastSearchResult> {
    const { page = 1, limit = 20 } = params;

    const popularQuery = `
      query getTopPodcasts($limitPerPage: Int!, $page: Int!) {
        getTopChartsByCountry(
          taddyType: PODCASTSERIES
          country: UNITED_STATES_OF_AMERICA
          limitPerPage: $limitPerPage
          page: $page
        ) {
          topChartsId
          podcastSeries {
            uuid
            name
            description
            imageUrl
            totalEpisodesCount
            itunesId
            genres
            hash
            childrenHash
            popularityRank
            itunesInfo {
              uuid
              baseArtworkUrlOf(size: 640)
            }
          }
        }
      }
    `;

    const data = await this.queryTaddy(popularQuery, {
      limitPerPage: limit,
      page: page,
    });

    const podcasts: Podcast[] = data.getTopChartsByCountry.podcastSeries.map((podcast: any) => {
      const transformed = this.transformTaddyToDatabase(podcast);
      return {
        name: transformed.name,
        description: transformed.description,
        image_url: transformed.image_url,
        total_episodes_count: transformed.total_episodes_count,
        itunes_id: transformed.itunes_id,
      };
    });

    return {
      podcasts,
      total: podcasts.length,
      hasMore: podcasts.length === limit,
    };
  }

  // async getPodcastById(id: string): Promise<ExternalPodcast | null> {
  //   // For Taddy provider, we could implement a direct API call to get podcast by ID
  //   // But Taddy's API structure makes this challenging, so we'll return null
  //   // and let the main service handle this through the database provider
  //   return null;
  // }

  async getEpisodes(params: EpisodeSearchParams): Promise<ExternalPodcastEpisode[]> {
    const { podcastId, page = 1, limit = 20 } = params;

    const episodesQuery = `
      query GetPodcastEpisodes($uuid: ID!, $page: Int!, $limitPerPage: Int!) {
        getPodcastSeries(uuid: $uuid) {
          uuid
          episodes(
            sortOrder: LATEST
            page: $page
            limitPerPage: $limitPerPage
          ) {
            uuid
            name
            description
            datePublished
            audioUrl
            duration
            imageUrl
          }
        }
      }
    `;

    const data = await this.queryTaddy(episodesQuery, {
      uuid: podcastId,
      page: page,
      limitPerPage: limit,
    });

    const taddyEpisodes = data.getPodcastSeries?.episodes || [];

    return taddyEpisodes.map((episode: any) => ({
      name: episode.name,
      description: episode.description,
      date_published: episode.datePublished,
      duration: episode.duration,
      audio_url: episode.audioUrl,
      image_url: episode.imageUrl,
    }));
  }
} 
