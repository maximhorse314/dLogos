import { useMemo, useState, useEffect } from "react";
import { Podcast, PodcastNomination } from "@/interfaces/podcast";
import { usePodcastNominations } from "@/hooks/usePodcastNominations";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { usePodcastFavorites } from "@/hooks/usePodcastFavorites";

import type { FavoriteItem } from "@/lib/favorites/favoriteItem";

export type { FavoriteItem };

/**
 * Subcomponent that fetches nominations and vote counts for a single podcast
 * This allows us to conditionally fetch data per podcast without violating hooks rules
 */
export function PodcastNominationsDataFetcher({ 
  podcastId, 
  onDataReady 
}: { 
  podcastId: string; 
  onDataReady: (data: { nomineesCount: number; votesCount: number; topNominees: PodcastNomination[] }) => void;
}) {
  // Fetch top 3 nominations for this specific podcast
  const { nominations } = usePodcastNominations({
    podcastId: podcastId,
    groupByVoter: false,
    limitNominations: 3,
    includePodcast: false,
    includeVotes: false,
  });

  // Fetch total vote count for this podcast
  const { count: votesCount } = usePodcastNominationVotesCount({
    podcast_id: podcastId,
  });

  // Fetch total nominee count for this podcast
  const { count: nomineesCount } = usePodcastNominationVotesCount({
    podcast_id: podcastId,
    distinct_voter: false,
  });

  // Process data and send it back via callback
  useEffect(() => {
    onDataReady({
      nomineesCount: nomineesCount || 0,
      votesCount: votesCount || 0,
      topNominees: nominations || [],
    });
  }, [nominations, votesCount, nomineesCount, onDataReady]);

  return null;
}

/**
 * Custom hook to fetch and process favorite podcasts with nominations data
 * Uses a subcomponent pattern to avoid conditional hooks
 * 
 * This differs from usePodcastFavorites by also fetching nomination and vote count data
 * for each podcast via per-podcast subcomponents
 */
export function useFavoritePodcastsWithNominations() {
  // State to hold nominations data for each podcast
  const [podcastNominationsData, setPodcastNominationsData] = useState<Map<string, {
    nomineesCount: number;
    votesCount: number;
    topNominees: PodcastNomination[];
  }>>(new Map());

  // Fetch favorite podcasts using the dedicated hook
  const { favorites: favoritePodcasts } = usePodcastFavorites(10, 1);

  // Create callback factory for each podcast
  const createDataReadyCallback = useMemo(() => {
    return (podcastId: string) => (data: { nomineesCount: number; votesCount: number; topNominees: PodcastNomination[] }) => {
      setPodcastNominationsData(prev => {
        const newMap = new Map(prev);
        newMap.set(podcastId, data);
        return newMap;
      });
    };
  }, []);

  // Process podcasts with nomination data
  const podcastItems = useMemo((): FavoriteItem[] => {
    return favoritePodcasts.map((podcast) => {
      const nominationData: { nomineesCount: number; votesCount: number; topNominees: PodcastNomination[] } = podcastNominationsData.get(podcast.id) || {
        nomineesCount: 0,
        votesCount: 0,
        topNominees: []
      };

      return {
        id: podcast.id,
        name: podcast.name || "Untitled Podcast",
        logo: podcast.image_url || "",
        creator: podcast.host || "Podcast",
        verified: false,
        active: false,
        dateAdded: new Date(podcast.created_at || Date.now()),
        type: "podcasts",
        href: `/podcasts/${podcast.slug}`,
        nomineesCount: nominationData.nomineesCount,
        votesCount: nominationData.votesCount,
        topNominees: nominationData.topNominees
      };
    });
  }, [favoritePodcasts, podcastNominationsData]);

  // Create data fetcher components for each podcast
  const NominationsFetchers = useMemo(() => {
    return favoritePodcasts.map((podcast) => (
      <PodcastNominationsDataFetcher
        key={podcast.id}
        podcastId={podcast.id}
        onDataReady={createDataReadyCallback(podcast.id)}
      />
    ));
  }, [favoritePodcasts, createDataReadyCallback]);

  // Return both the items and the components that need to be rendered
  return {
    items: podcastItems,
    // Render all data fetchers for each podcast
    NominationsFetchers: NominationsFetchers.length > 0 ? <>{NominationsFetchers}</> : null
  };
}
