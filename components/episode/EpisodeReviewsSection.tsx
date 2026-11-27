import React from "react";
import { GlassCard } from "@/components/v3";
import { EpisodeSectionHeader } from "./EpisodeSectionHeader";
import { useEpisodeRatings } from "@/hooks/useEpisodeRatings";
import { StarRating } from "./StarRating";

interface EpisodeReviewsSectionProps {
  episodeId: string;
  initialCount?: number;
}

/** Half-star-aware row (shared display component). */
function StarRow({ count }: { count: number }) {
  return <StarRating value={count} starClassName="w-4 h-4" className="gap-0.5" />;
}

export function EpisodeReviewsSection({ episodeId, initialCount }: EpisodeReviewsSectionProps) {
  const { ratings, isLoading } = useEpisodeRatings(episodeId);

  const count = ratings?.count ?? initialCount ?? 0;
  const reviews = ratings?.reviews ?? [];

  const hasWrittenReviews = reviews.some((r) => r.review);

  return (
    <section id="reviews" className="scroll-mt-28">
      <EpisodeSectionHeader
        title="Ratings & reviews"
        subtitle={count === 0 ? "No ratings yet" : `${count} ${count === 1 ? "rating" : "ratings"}`}
      >
        {isLoading && !ratings ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div key={n} className="h-20 rounded-xl bg-gray-100 dark:bg-dld-white/[0.04] animate-pulse" />
            ))}
          </div>
        ) : !hasWrittenReviews ? (
          <p className="text-sm text-gray-500">
            No written reviews yet. Be the first to share what you thought.
          </p>
        ) : (
          <div className="space-y-4">
            {reviews
              .filter((r) => r.review)
              .map((review) => (
                <GlassCard key={review.id} hover={false} className="p-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold text-gray-900 dark:text-white">
                      {review.author.name ?? review.author.username ?? "Anonymous"}
                    </span>
                    <StarRow count={review.stars} />
                  </div>
                  <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                    {review.review}
                  </p>
                </GlassCard>
              ))}
          </div>
        )}
      </EpisodeSectionHeader>
    </section>
  );
}
