import {
  PodcastProvider,
  PodcastSearchParams,
  PodcastSearchResult,
  EpisodeSearchParams,
  ExternalPodcast,
  ExternalPodcastEpisode
} from "./index";
import { PodchaserPodcast } from "@/interfaces/podcast";

export class PodchaserPodcastProvider implements PodcastProvider {
  name = "podchaser";
  private apiUrl = "https://api.podchaser.com/graphql";
  private apiKey: string;

  constructor() {
    this.apiKey = process.env.PODCHASER_API_KEY || "";
  }

  isAvailable(): boolean {
    return !!this.apiKey;
  }

  private async queryPodchaser(query: string, variables?: Record<string, any>) {
    if (!this.isAvailable()) {
      throw new Error("Podchaser API key not configured");
    }

    try {
      const response = await fetch(this.apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          query,
          variables,
        }),
      });

      const result = await response.json();

      if (result.errors) {
        console.error("Podchaser API errors:", result.errors);
        throw new Error(result.errors[0].message || "Failed to query Podchaser API");
      }

      return result.data;
    } catch (error) {
      console.error("Podchaser API request failed:", error);
      throw error;
    }
  }

  private transformPodchaserToExternal(podcast: PodchaserPodcast): ExternalPodcast {
    return {
      name: podcast.title,
      description: podcast.description,
      image_url: podcast.imageUrl,
      total_episodes_count: podcast.numberOfEpisodes || 0,
      itunes_id: podcast.applePodcastsId ? parseInt(podcast.applePodcastsId.toString(), 10) : undefined,
      website_url: podcast.webUrl,
      author: {
        name: podcast.author?.name,
        email: podcast.author?.email,
      },
    };
  }

  async searchPodcasts(params: PodcastSearchParams): Promise<PodcastSearchResult> {
    const { search, page = 1, limit = 12 } = params;

    if (!search) {
      throw new Error("Search term is required for Podchaser search");
    }

    const searchQuery = `
      query searchPodcasts($search: String!, $limit: Int!) {
        podcasts(searchTerm: $search, sort: {sortBy: FOLLOWER_COUNT, direction: DESCENDING}, first: $limit) {
          paginatorInfo {
            currentPage,
            hasMorePages,
            lastPage,
          },
          data {
            id
            title
            description
            sanitizedDescription
            htmlDescription
            url
            webUrl
            rssUrl
            imageUrl
            language
            modifiedDate
            numberOfEpisodes
            avgEpisodeLength
            daysBetweenEpisodes
            startDate
            latestEpisodeDate
            applePodcastsId
            applePodcastsIds
            spotifyId
            categories { title }
            socialLinks {
              twitter
              facebook
              instagram
              youtube
              linkedin
              tiktok
              patreon
              twitch
            }
            author { email, name }
            credits(filters: { role: ["HOST"] }, first: 1) {
              data {
                creator {
                  name
                  socialLinks { twitter }
                }
              }
            }
          }
        }
      }
    `;

    // Calculate cursor for pagination (Podchaser uses cursor-based pagination)
    // const after = page > 1 ? Buffer.from(`arrayconnection:${(page - 1) * limit - 1}`).toString('base64') : null;

    const data = await this.queryPodchaser(searchQuery, {
      search,
      limit,
    });

    const podcasts: ExternalPodcast[] = data.podcasts.data.map((podcast: PodchaserPodcast) =>
      this.transformPodchaserToExternal(podcast)
    );

    return {
      podcasts,
      // total: data.podcasts.paginatorInfo.lastPage * limit, // Approximate total
      // hasMore: data.podcasts.paginatorInfo.hasMorePages,
    };
  }

  async getTopPodcasts(params: Omit<PodcastSearchParams, "search">): Promise<PodcastSearchResult> {
    const { page = 0, limit = 12 } = params;

    const topPodcastsQuery = `
      query getTopPodcasts($first: Int!, $page: Int!) {
        topPodcasts(first: $first, page: $page) {
          paginatorInfo {
            currentPage,
            hasMorePages,
            lastPage,
          },
          data {
            id
            title
            description
            sanitizedDescription
            htmlDescription
            url
            webUrl
            rssUrl
            imageUrl
            language
            modifiedDate
            numberOfEpisodes
            avgEpisodeLength
            daysBetweenEpisodes
            startDate
            latestEpisodeDate
            applePodcastsId
            applePodcastsIds
            spotifyId
            categories { title }
            socialLinks {
              twitter
              facebook
              instagram
              youtube
              linkedin
              tiktok
              patreon
              twitch
            }
            author { email }
            credits(filters: { role: ["HOST"] }, first: 1) {
              data {
                creator {
                  name
                  socialLinks { twitter }
                }
              }
            }
          }
        }
      }
    `;

    // const after = page > 1 ? Buffer.from(`arrayconnection:${(page - 1) * limit - 1}`).toString('base64') : null;

    const data = await this.queryPodchaser(topPodcastsQuery, {
      first: limit,
      page: page >= 1 ? page - 1 : 0,
    });

    const podcasts: ExternalPodcast[] = data.topPodcasts.data.map((podcast: PodchaserPodcast) =>
      this.transformPodchaserToExternal(podcast)
    );

    return {
      podcasts,
      // total: data.topPodcasts.totalCount,
      // hasMore: data.topPodcasts.pageInfo.hasNextPage,
    };
  }

  async getEpisodes(params: EpisodeSearchParams): Promise<ExternalPodcastEpisode[]> {
    const { podcastId, page = 0, limit = 10 } = params;

    const episodesQuery = `
      query getPodcastEpisodes($podcastId: ID!, $first: Int!, $page: Int!) {
        podcast(id: $podcastId) {
          episodes(first: $first, after: $after, orderBy: PUBLISHED_AT_DESC) {
            edges {
              node {
                id
                title
                description
                publishedAt
                duration
                audioUrl
                imageUrl
              }
            }
            pageInfo {
              hasNextPage
              endCursor
            }
          }
        }
      }
    `;

    const after = page > 1 ? Buffer.from(`arrayconnection:${(page - 1) * limit - 1}`).toString("base64") : null;

    try {
      const data = await this.queryPodchaser(episodesQuery, {
        podcastId,
        first: limit,
        after,
      });

      if (!data.podcast || !data.podcast.episodes) {
        return [];
      }

      return data.podcast.episodes.edges.map((edge: any) => {
        const episode = edge.node;
        return {
          name: episode.title,
          description: episode.description,
          date_published: episode.publishedAt ? new Date(episode.publishedAt).getTime() / 1000 : undefined,
          duration: episode.duration,
          audio_url: episode.audioUrl,
          image_url: episode.imageUrl,
        };
      });
    } catch (error) {
      console.error("Error fetching episodes from Podchaser:", error);
      return [];
    }
  }
} 
