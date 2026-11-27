"use client";

import React, { useEffect, useState } from "react";
import NextLink from "next/link";
import { Sparkles, Users, Wand2 } from "lucide-react";

import Text from "@/components/ui/atoms/typography/Text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/v3";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { cn } from "@/utils/utils";
import { stripHtml } from "@/utils/stripHtml";
import { Podcast } from "@/interfaces/podcast";

const ROTATION_MS = 5000;

const formatNumber = (num: number) => {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
};

interface FeaturedPodcastHeroProps {
  podcasts: Podcast[];
  className?: string;
}

/**
 * Rotating "Featured Podcast" hero card for the /podcasts index.
 *
 * Cycles through real featured podcasts every 5s, with a soft fade transition,
 * manual dot navigation, and a "Featured" badge. Designed to anchor the top of
 * the page in place of the legacy hard-coded "Vote for X on Y" rotator.
 */
export function FeaturedPodcastHero({ podcasts, className }: FeaturedPodcastHeroProps) {
  const [index, setIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  // Reset index if podcasts list shrinks below current index
  useEffect(() => {
    if (index >= podcasts.length && podcasts.length > 0) setIndex(0);
  }, [podcasts.length, index]);

  // Auto-rotate every ROTATION_MS, pause on hover
  useEffect(() => {
    if (podcasts.length <= 1 || isHovered) return;
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % podcasts.length);
    }, ROTATION_MS);
    return () => clearInterval(id);
  }, [podcasts.length, isHovered]);

  if (podcasts.length === 0) return null;
  const podcast = podcasts[index];
  if (!podcast) return null;

  const description = stripHtml(podcast.description || "") ||
    "Discover thought-provoking conversations with the most nominated guests in the community.";

  return (
    <section
      className={cn("w-full", className)}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      aria-label="Featured podcast"
    >
      <GlassCard hover={false} className="overflow-hidden p-0">
        <div className="flex flex-col lg:flex-row gap-0">
          {/* Image side */}
          <div className="relative w-full lg:w-[360px] shrink-0">
            <NextLink href={`/podcasts/${podcast.slug}`}>
              <div className="relative aspect-square lg:h-full overflow-hidden group">
                <PodcastImage
                  key={podcast.id}
                  src={podcast.image_url || "/placeholder-podcast.png"}
                  alt={podcast.name || "Featured podcast"}
                  width={400}
                  height={400}
                  className="w-full h-full object-cover transition-all duration-700 group-hover:scale-105 animate-in fade-in"
                />
                {/* Decorative gradient — fades right on desktop so content overlays cleanly */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-white/30 lg:dark:to-black/50 pointer-events-none" />
              </div>
            </NextLink>
          </div>

          {/* Content side — fixed min-height + flex-col stops layout from
              jumping when descriptions of different lengths rotate in. */}
          <div className="flex-1 p-6 lg:p-8 flex flex-col gap-4 lg:min-h-[360px]">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Badge className="bg-dld-gold2/15 text-dld-goldInk border border-dld-gold2/30 hover:bg-dld-gold2/25">
                  <Sparkles className="w-3 h-3 mr-1.5" />
                  Featured Podcast
                </Badge>
              </div>

              <NextLink href={`/podcasts/${podcast.slug}`}>
                <h3
                  key={`title-${podcast.id}`}
                  className="font-author text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white hover:text-dld-violet transition-colors cursor-pointer animate-in fade-in duration-500"
                >
                  {podcast.name || "Featured Podcast"}
                </h3>
              </NextLink>

              <Text
                key={`desc-${podcast.id}`}
                variant="bodyM"
                className="text-gray-500 dark:text-gray-400 line-clamp-3 min-h-[4.5rem] animate-in fade-in duration-500"
              >
                {description}
              </Text>
            </div>

            {/* Bottom row — pushed to bottom by mt-auto so rotation never
                drifts the CTA. Stats on the left, CTA pinned bottom-right. */}
            <div className="mt-auto flex flex-col gap-4">
              <div className="flex items-center gap-4 text-sm text-gray-500 dark:text-gray-400">
                <span className="flex items-center gap-1.5">
                  <Users className="w-4 h-4" />
                  {podcast.nominations_count || 0} nominees
                </span>
                <span className="flex items-center gap-1.5">
                  <Wand2 className="w-4 h-4" />
                  {formatNumber(podcast.votes_count || 0)} votes
                </span>
              </div>

              <div className="flex items-center justify-between gap-4">
                {/* Rotation dots — bottom-left */}
                {podcasts.length > 1 ? (
                  <div className="flex items-center gap-2" role="tablist" aria-label="Featured podcast carousel">
                    {podcasts.map((p, i) => (
                      <button
                        key={p.id}
                        type="button"
                        role="tab"
                        aria-selected={i === index}
                        aria-label={`Show featured podcast ${i + 1}`}
                        onClick={() => setIndex(i)}
                        className={cn(
                          "h-1.5 rounded-full transition-all duration-300",
                          i === index
                            ? "w-8 bg-dld-violet"
                            : "w-2 bg-gray-300 dark:bg-dld-white/20 hover:bg-gray-400 dark:hover:bg-dld-white/30",
                        )}
                      />
                    ))}
                  </div>
                ) : (
                  <div />
                )}

                {/* CTA — bottom-right */}
                <NextLink href={`/podcasts/${podcast.slug}`}>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="bg-dld-violet hover:bg-dld-violet/90 text-white border-0"
                  >
                    Explore Podcast →
                  </Button>
                </NextLink>
              </div>
            </div>
          </div>
        </div>
      </GlassCard>
    </section>
  );
}

export default FeaturedPodcastHero;
