import { SpeakerCardTopicProps } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard.types";
import { StatsGridProps } from "@/components/ui/organisms/stats-grid/StatsGrid.types";
import { CarouselSpeakerData } from "@/data/mockCarouselSpeakers";

export type HeroSlideType = "speaker" | "topic" | "stats";

export interface SpeakerSlide {
  type: "speaker";
  data: CarouselSpeakerData;
}

export interface TopicSlide {
  type: "topic";
  data: SpeakerCardTopicProps;
}

export interface StatsSlide {
  type: "stats";
  data: StatsGridProps;
}

export type HeroSlide = SpeakerSlide | TopicSlide | StatsSlide;

export interface HeroCarouselProps {
  slides: HeroSlide[];
  autoPlayInterval?: number;
  showDots?: boolean;
  showArrows?: boolean;
  className?: string;
}

