import * as React from "react";
import Image from "next/image";
import { cn } from "utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { AvatarGroup } from "@/components/ui/molecules/avatar-group/AvatarGroup";
import { BaseSpeakerCardProps } from "../SpeakerCard.types";
import { CardMetric } from "@/types/ui/card";

export interface SpeakerCardFanProps extends Omit<BaseSpeakerCardProps, "secondaryTitle" | "secondaryImage"> {
  secondaryTitle?: string;
  secondaryImage?: { src: string; alt: string; size?: string };
  fansInfo?: {
    fans: Array<{
      src: string;
      alt: string;
      name?: string;
    }>;
    label: string;
  };
  metric?: CardMetric;
  isSpeaker?: boolean;
}

export const SpeakerCardFan: React.FC<SpeakerCardFanProps> = ({
  title,
  primaryImage,
  fansInfo,
  metric,
  isSpeaker = false,
  className,
}) => {
  return (
    <div
      className={cn(
        "w-80 h-[496px] p-6 rounded-2xl inline-flex flex-col justify-between items-start relative overflow-hidden cursor-pointer transition-transform duration-300 hover:scale-105",
        isSpeaker && "ring-2 ring-amber-400 ring-offset-2 ring-offset-gray-900",
        className
      )}
    >
      {/* Background Image */}
      <div className="absolute inset-0 z-0">
        <Image
          src={primaryImage.src}
          alt={primaryImage.alt}
          fill
          className="object-cover"
        />
        {/* Dark gradient overlay for text readability */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/60" />
      </div>

      {/* Content */}
      <div className="relative z-10 self-stretch flex flex-col justify-start items-start gap-1">
        <Text
          variant="h4"
          className="self-stretch text-white text-2xl font-author leading-8"
        >
          {title}
        </Text>
      </div>

      {/* Bottom section with fans or metric */}
      <div className="relative z-10 self-stretch inline-flex justify-between items-end">
        {/* Metric (votes) on the left */}
        {metric && (
          <div className="flex items-center gap-2">
            <span className="text-2xl font-bold text-white">
              {typeof metric.value === "number" ? metric.value.toLocaleString() : metric.value}
            </span>
            <span className="text-xs uppercase text-white/70 font-medium">
              {metric.label}
            </span>
          </div>
        )}

        {/* Fans info on the right */}
        {fansInfo?.fans && fansInfo.fans.length > 0 && (
          <div className="inline-flex flex-col justify-center items-center gap-2">
            {/* Avatar row */}
            <AvatarGroup
              avatars={fansInfo.fans.map((fan) => ({
                src: fan.src,
                alt: fan.alt,
                name: fan.name,
              }))}
              max={5}
              size="md"
              variant="hexagon"
              spacing="tight"
              showCount={false}
            />
            {/* Label */}
            <div className="h-6 py-1 rounded-lg inline-flex justify-start items-center gap-2.5 overflow-hidden">
              <Text
                variant="bodyS"
                className="text-center text-white/70 text-sm font-normal font-dm-sans leading-6"
              >
                {fansInfo.label}
              </Text>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SpeakerCardFan;



