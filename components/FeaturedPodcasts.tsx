"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Sparkles, Headphones, ExternalLink } from "lucide-react";
import { Podcast } from "@/interfaces/podcast";
import { PodcastImage } from "@/components/ui/PodcastImage";
import useSWR from "swr";
import { SWR_KEYS } from "@/utils/swrKeys";
import { captureEvent } from "@/utils/analytics";
import { generatePodcastUrl } from "@/utils/utils";

// SWR fetcher function
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch");
  }
  return response.json();
};

export function FeaturedPodcasts() {
  // SWR hook for featured podcasts
  const {
    data: featuredPodcastsData,
    isLoading: isFeaturedPodcastsLoading,
  } = useSWR(
    SWR_KEYS.podcasts({ is_featured: true }),
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60000, // 1 minute deduplication for featured content
      focusThrottleInterval: 60000,
      errorRetryCount: 1,
    }
  );

  // Transform featured podcasts data
  const featuredPodcasts: Podcast[] = useMemo(() => {
    if (!featuredPodcastsData?.success || !featuredPodcastsData?.data?.podcasts) return [];

    return featuredPodcastsData.data.podcasts;
  }, [featuredPodcastsData]);

  // Don't render if no featured podcasts and not loading
  if (!isFeaturedPodcastsLoading && featuredPodcasts.length === 0) {
    return null;
  }

  return (
    <section className="pt-16">
      <div className="px-6 md:px-8 mb-6">
        <div className="flex items-center gap-3 pb-4 border-b border-border">
          <Sparkles className="h-6 w-6 lg:h-7 lg:w-7" />
          <h2 className="text-2xl lg:text-3xl font-bold">
            Featured Podcasts
          </h2>
        </div>
      </div>
      <div className="overflow-x-auto px-6 md:px-8 pb-12">
        <div className="flex gap-6 pb-4 pt-4" style={{ width: "max-content" }}>
          {isFeaturedPodcastsLoading ? (
            // Loading skeleton for featured podcasts
            [...Array(3)].map((_, index) => (
              <div key={index} className="w-[180px] flex-shrink-0">
                <div className="w-full aspect-square rounded-xl bg-gray-200 dark:bg-gray-700 animate-pulse mb-4" />
                <div className="space-y-2">
                  <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
                  <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4 animate-pulse" />
                </div>
              </div>
            ))
          ) : (
            featuredPodcasts.map((podcast: Podcast) => (
            <Link 
              key={podcast.id} 
              href={generatePodcastUrl(podcast.slug) || ""}
              className="block"
              onClick={() => {
                captureEvent("podcast_v1:podcast_card_click", {
                  podcast_id: podcast.id,
                  podcast_name: podcast.name,
                  podcast_slug: podcast.slug,
                  source: "featured_section",
                  total_episodes: podcast.total_episodes_count,
                  followers_count: podcast.followers_count
                });
              }}
            >
              <div className="w-[180px] flex-shrink-0 group cursor-pointer">
                {/* Podcast Cover Image */}
                <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-800 mb-4 group-hover:scale-[1.02] transition-transform duration-300">
                  <PodcastImage
                    src={podcast.image_url || ""}
                    alt={podcast.name || "Podcast"}
                    width={180}
                    height={180}
                    className="w-full h-full object-cover"
                  />
                  {/* Overlay for better text readability if needed */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                </div>
                
                {/* Podcast Info */}
                <div className="space-y-1">
                  <h3 className="font-bold text-lg text-gray-900 dark:text-white transition-colors duration-300 line-clamp-2">
                    {podcast.name || "Unnamed Podcast"}
                  </h3>
                  <p className="text-gray-500 dark:text-gray-400 text-sm">
                    {podcast.followers_count ? `${podcast.followers_count} followers` : "No followers yet"}
                  </p>
                </div>
              </div>
            </Link>
          )))}
          
          {/* CTA Card - Want your pod featured? */}
          <a 
            href="https://form.typeform.com/to/YOUR_TYPEFORM_ID" 
            target="_blank" 
            rel="noopener noreferrer"
            className="block"
            onClick={() => {
              captureEvent("podcast_v1:featured_cta_button_click", {
                source: "featured_section",
                cta_type: "want_pod_featured"
              });
            }}
          >
            <div className="w-[180px] flex-shrink-0 group cursor-pointer">
              {/* CTA Card */}
              <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-gradient-to-br from-purple-100 to-blue-100 dark:from-purple-900/20 dark:to-blue-900/20 border-2 border-dashed border-purple-300 dark:border-purple-600 mb-4 group-hover:scale-[1.02] transition-all duration-300 hover:border-purple-500 dark:hover:border-purple-400">
                <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                  <div className="w-12 h-12 bg-purple-500 rounded-full flex items-center justify-center mb-3 group-hover:scale-110 transition-transform duration-300">
                    <Headphones className="w-6 h-6 text-white" />
                  </div>
                  <h4 className="font-bold text-sm text-purple-700 dark:text-purple-300 mb-1">
                    Want your pod featured?
                  </h4>
                  <div className="flex items-center gap-1 text-xs text-purple-600 dark:text-purple-400">
                    <span>Submit here</span>
                    <ExternalLink className="w-3 h-3" />
                  </div>
                </div>
              </div>
              
            </div>
          </a>
        </div>
      </div>
    </section>
  );
}