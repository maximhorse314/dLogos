import React from "react";
import { cn } from "@/utils/utils";
import { Carousel, CarouselContent, CarouselItem, CarouselDots } from "@/components/ui/carousel";
import { SpeakerCard } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard";
import { StatsGrid } from "@/components/ui/organisms/stats-grid/StatsGrid";
import { mapSpeakerDataToCardProps } from "@/utils/cardMappers";
import { HeroCarouselProps } from "./HeroCarousel.types";

export const HeroCarousel: React.FC<HeroCarouselProps> = ({
  slides,
  autoPlayInterval = 5000,
  showDots = true,
  showArrows = false,
  className,
}) => {
  const renderSlide = (slide: HeroCarouselProps["slides"][0], index: number) => {
    switch (slide.type) {
      case "speaker":
        // Use the same mapping logic as SpeakerCarousel with standard variant config
        const baseProps = mapSpeakerDataToCardProps(slide.data, { width: 140, height: 140 });
        return (
          <SpeakerCard
            {...baseProps}
            variant="standard"
            metric={undefined} // Don't show metric for standard variant
            avatarGroup={slide.data.communityAvatars ? {
              avatars: slide.data.communityAvatars.map((src, idx) => ({
                src,
                alt: `Fan ${idx + 1}`,
                name: `Fan ${idx + 1}`,
              })),
              max: 5,
              label: `${slide.data.communityCount || 0} FANS`,
            } : undefined}
            className="dark:border dark:border-dld-white/50 rounded-2xl p-4 sm:p-6 dark:backdrop-blur-sm dark:bg-dld-white/10 w-full"
          />
        );
      case "topic":
        return (
          <SpeakerCard
            {...slide.data}
            variant="topic"
            className="dark:border dark:border-dld-white/50 rounded-2xl p-4 sm:p-6 dark:backdrop-blur-sm dark:bg-dld-white/10"
          />
        );
      case "stats":
        return (
          <StatsGrid {...slide.data} itemClassName="rounded-[32px]" />
        );
      default:
        return null;
    }
  };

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
          {slides.map((slide, index) => (
            <CarouselItem key={index} className="pl-4 flex justify-center items-center">
              {renderSlide(slide, index)}
            </CarouselItem>
          ))}
        </CarouselContent>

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

export default HeroCarousel;

