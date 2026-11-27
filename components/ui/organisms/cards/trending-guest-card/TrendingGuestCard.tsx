import React from "react";
import { cn } from "@/utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { SpeakerCard } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard";
import { TrendingGuestCardProps } from "./TrendingGuestCard.types";

export const TrendingGuestCard: React.FC<TrendingGuestCardProps> = ({
  title,
  description,
  speakerCardProps,
  className,
}) => {
  // Enhanced props - fansInfo will be handled by SpeakerCardLive internally
  // renderMetric is only used if fansInfo is not provided
  // Since TrendingGuestCard always uses "live" variant, we can safely check for fansInfo
  const hasFansInfo = speakerCardProps.variant === "live" && 
    "fansInfo" in speakerCardProps && 
    speakerCardProps.fansInfo !== undefined;
  
  const enhancedSpeakerCardProps = {
    ...speakerCardProps,
    variant: "live" as const,
    // If fansInfo is provided, SpeakerCardLive will use it for the metric display
    // Otherwise, we can provide a custom renderMetric
    ...(hasFansInfo
      ? {}
      : {
          renderMetric: () => (
            <div className="flex flex-col gap-1">
              <span className="text-dld-white text-sm font-semibold">
                {speakerCardProps.metric?.value.toLocaleString() || "0"}
              </span>
              <span className="text-dld-white/60 text-xs uppercase">
                {speakerCardProps.metric?.label || "Votes"}
              </span>
            </div>
          ),
        }),
  };

  return (
    <div className={cn("flex flex-col gap-16 bg-dld-darkGrey rounded-3xl md:p-12 p-6 items-center", className)}>
      {/* Header */}
      <div className="text-center">
        <Text variant="h5" className="text-dld-white">
          {title}
        </Text>
        <Text variant="bodyM" className="text-dld-white/80 mt-4">
          {description}
        </Text>
      </div>

      {/* Speaker Card */}
      <SpeakerCard
        {...enhancedSpeakerCardProps}
        primaryImage={{
          ...enhancedSpeakerCardProps.primaryImage,
          size: "size-[48px] md:size-[80px]",
        }}
        {...(enhancedSpeakerCardProps.secondaryImage && {
          secondaryImage: {
            ...enhancedSpeakerCardProps.secondaryImage,
            size: "size-[48px] md:size-[96px]",
          },
        })}
        className="bg-[linear-gradient(163.34deg,rgb(var(--dld-violet))_-87.98%,rgb(var(--dld-black))_162.33%)] border-none"
      />
    </div>
  );
};

export default TrendingGuestCard;

