import { SpeakerCardLiveProps } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard.types";

export interface TrendingGuestCardProps {
  title: string;
  description: string;
  speakerCardProps: Omit<SpeakerCardLiveProps, "className">;
  className?: string;
}

