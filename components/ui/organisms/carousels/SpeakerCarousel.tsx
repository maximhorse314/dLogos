import React from "react";
import { SpeakerCard } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard";
import { cn } from "@/utils/utils";
import { Carousel, CarouselContent, CarouselItem, CarouselDots, CarouselPrevious, CarouselNext } from "@/components/ui/carousel";
import { mapSpeakerDataToCardProps } from "@/utils/cardMappers";
import type { CarouselSpeakerData } from "@/data/mockCarouselSpeakers";

export type SpeakerCarouselVariant = "trending" | "standard" | "featured" | "minimal";

export interface SpeakerCarouselProps {
  // Data
  speakers: CarouselSpeakerData[];
  
  // Variant presets
  variant?: SpeakerCarouselVariant;
  
  // Card configuration (overrides variant defaults)
  cardConfig?: {
    showBadge?: boolean;
    badgeLabel?: string;
    badgeIcon?: string;
    showProgress?: boolean;
    showAction?: boolean;
    showMetric?: boolean;
    actionLabel?: string;
    actionUrl?: string;
    // When provided, takes precedence over `actionUrl` — the card renders a
    // button that calls this handler instead of a Link. Receives the speaker
    // for the clicked card so callers can seed the engage modal with it.
    onActionClick?: (speaker: CarouselSpeakerData) => void;
    actionVariant?: "primary" | "secondary" | "primaryDark";
    imageSize?: { width: number; height: number };
    avatarLabel?: (count: number) => string;
    cardClassName?: string;
  };
  
  // Carousel behavior
  autoPlayInterval?: number;
  showDots?: boolean;
  showArrows?: boolean;
  
  // Styling
  className?: string;
}

// Variant preset configurations
const VARIANT_CONFIGS = {
  trending: {
    showBadge: true,
    badgeLabel: "Trending",
    badgeIcon: "trending",
    showProgress: true,
    showAction: true,
    showMetric: true,
    actionLabel: "VOTE NOW",
    // Consumers pass `onActionClick` to open the engage modal. The legacy
    // /podcasts/nominate URL is deprecated and intentionally not set here so
    // a forgotten consumer surfaces as a no-op rather than a stale page link.
    actionVariant: "primaryDark" as const,
    avatarLabel: (count: number) => `+${count} comments`,
  },
  standard: {
    showBadge: false,
    showProgress: false,
    showAction: false,
    showMetric: false, // Don't show metric for standard variant to allow avatarGroup
    imageSize: { width: 140, height: 140 },
    avatarLabel: (count: number) => `${count} FANS`,
    cardClassName: "border border-dld-white/50 backdrop-blur-sm bg-dld-white/10 rounded-2xl p-4 sm:p-6",
  },
  featured: {
    showBadge: false,
    showProgress: false,
    showAction: true,
    showMetric: false, // Don't show metric to allow avatarGroup
    actionLabel: "VIEW PROFILE",
    actionUrl: "/speakers",
    actionVariant: "primary" as const,
    avatarLabel: (count: number) => `${count} supporters`,
  },
  minimal: {
    showBadge: false,
    showProgress: false,
    showAction: false,
    showMetric: false, // Don't show metric to allow avatarGroup
    avatarLabel: (count: number) => `${count} fans`,
  },
};

export const SpeakerCarousel: React.FC<SpeakerCarouselProps> = ({
  speakers,
  variant = "trending",
  cardConfig,
  autoPlayInterval = 5000,
  showDots = true,
  showArrows = false,
  className,
}) => {
  // Merge variant config with custom config
  const variantDefaults = VARIANT_CONFIGS[variant];
  const config = { ...variantDefaults, ...cardConfig };

  // Determine card variant based on carousel variant
  const cardVariant = variant === "trending" ? "trending" : "standard";

  return (
    <div className={cn("relative w-full max-w-sm sm:max-w-md", className)}>
      <Carousel
        opts={{
          loop: true,
          align: "start",
        }}
        autoPlay={true}
        autoPlayInterval={autoPlayInterval}
        stopOnInteraction={false}
        stopOnMouseEnter={true}
        className="w-full"
      >
        <CarouselContent className="-ml-4">
          {speakers.map((speaker, index) => {
            const baseProps = mapSpeakerDataToCardProps(speaker, config.imageSize);
            
            return (
              <CarouselItem key={index} className="pl-4">
                <SpeakerCard
                  {...baseProps}
                  variant={cardVariant}
                  // Conditionally remove metric if showMetric is false
                  metric={config.showMetric ? baseProps.metric : undefined}
                  badge={config.showBadge ? {
                    label: config.badgeLabel || "Featured",
                    icon: config.badgeIcon || "star",
                  } : undefined}
                  progress={config.showProgress && speaker.progressValue !== undefined ? {
                    current: speaker.progressValue,
                    max: speaker.progressMax || 100,
                    variant: "gold",
                  } : undefined}
                  avatarGroup={speaker.communityAvatars ? {
                    avatars: speaker.communityAvatars.map((src, idx) => ({
                      src,
                      alt: `Fan ${idx + 1}`,
                      name: `Fan ${idx + 1}`,
                    })),
                    max: 5,
                    label: config.avatarLabel?.(speaker.communityCount || 0) || `${speaker.communityCount} fans`,
                  } : undefined}
                  action={config.showAction ? (
                    config.onActionClick
                      ? {
                          label: config.actionLabel || "VIEW",
                          onClick: () => config.onActionClick?.(speaker),
                          variant: config.actionVariant || "primary",
                        }
                      : {
                          label: config.actionLabel || "VIEW",
                          url: config.actionUrl || "#",
                          variant: config.actionVariant || "primary",
                        }
                  ) : undefined}
                  className={config.cardClassName}
                />
              </CarouselItem>
            );
          })}
        </CarouselContent>

        {/* Navigation Arrows */}
        {showArrows && (
          <>
            <CarouselPrevious className="absolute left-2 sm:left-4 top-1/2 transform -translate-y-1/2 z-10 bg-dld-white/20 hover:bg-dld-white/30 rounded-full p-2 transition-colors" />
            <CarouselNext className="absolute right-2 sm:right-4 top-1/2 transform -translate-y-1/2 z-10 bg-dld-white/20 hover:bg-dld-white/30 rounded-full p-2 transition-colors" />
          </>
        )}

        {/* Dots Indicator */}
        {showDots && (
          <CarouselDots
            className="flex justify-center mt-4 sm:mt-6 space-x-1 sm:space-x-2"
            activeClassName="bg-dld-white/80"
            inactiveClassName="bg-dld-white/50 hover:bg-dld-white/80 w-1.5 h-1.5 sm:w-2 sm:h-2"
          />
        )}
      </Carousel>
    </div>
  );
};

export default SpeakerCarousel;

