import * as React from "react";
import { cn } from "utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { Tag } from "@/components/ui/atoms/tag/Tag";
import { BaseSpeakerCardProps } from "../SpeakerCard.types";
import { CardImage, CardMetric } from "@/types/ui/card";
import SpeakerCardSimple from "./SpeakerCardSimple";

export interface SpeakerCardTopicProps extends Omit<BaseSpeakerCardProps, "secondaryTitle" | "secondaryImage"> {
  variant: "topic";
  secondaryTitle?: string;
  secondaryImage?: CardImage;
  caption: string;
  badge?: {
    label: string;
    icon?: string;
  };
  metrics?: {
    favorites?: number;
    comments?: number;
    votes?: number;
  };
  renderMetric?: () => React.ReactNode;
}

export const SpeakerCardTopic: React.FC<SpeakerCardTopicProps> = ({
  primaryImage,
  secondaryTitle,
  secondaryImage,
  caption,
  badge,
  metrics,
  className,
  renderMetric,
}) => {
  const formatValue = (value: number): string => {
    return value.toLocaleString();
  };

  return (
    <div
      className={cn(
        "lg:w-[440px] lg:h-[260px] w-full h-auto flex-shrink-0 relative rounded-2xl border border-dld-white/50 backdrop-blur-sm bg-dld-white/10 p-4 sm:p-6 flex flex-col justify-between",
        className
      )}
    >
      {/* Top Section: Speaker/Podcast Info and Badge */}
      <div className="flex justify-between items-start mb-4">
        {/* Speaker and Podcast using SpeakerCardSimple */}
        {secondaryImage?.src && secondaryTitle ? (
          <SpeakerCardSimple
            primaryImage={{
              ...primaryImage,
              size: "xs",
            }}
            secondaryTitle={secondaryTitle}
            secondaryImage={{
              ...secondaryImage,
              size: "xs",
            }}
            className="justify-start"
          />
        ) : null}

        {/* Badge with Tag component */}
        {badge && (
          <div className="flex items-center gap-1.5">
            <Tag
              size="md"
              variant="default"
              textVariant="bodyS"
              label={badge.label}
              className="dark:bg-dld-black"
              textClassName="bg-gradient-to-r from-dld-gold2 to-dld-gold3 bg-clip-text text-transparent"
            />
          </div>
        )}
      </div>

      {/* Caption/Question Text */}
      <div className="my-4 flex-1">
        <Text variant="bodyL" className="text-dld-white/60">
          {caption}
        </Text>
      </div>

      {/* Bottom Section: Metrics */}
      {renderMetric ? (
        renderMetric()
      ) : metrics ? (
        <div className="flex gap-4 justify-start items-center">
          {metrics.favorites !== undefined && (
            <div className="flex items-center gap-1">
              <Icon variant="heart" className="w-6 h-6 text-dld-gold1" />
              <Text variant="bodyM" className="text-dld-white">
                {formatValue(metrics.favorites)}
              </Text>
            </div>
          )}
          {metrics.comments !== undefined && (
            <div className="flex items-center gap-1">
              <Icon variant="comment" className="w-6 h-6 text-dld-gold1" />
              <Text variant="bodyM" className="text-dld-white">
                {formatValue(metrics.comments)}
              </Text>
            </div>
          )}
          {metrics.votes !== undefined && (
            <div className="flex items-center gap-1">
              <Icon variant="check" className="w-6 h-6 text-dld-gold1" />
              <Text variant="bodyM" className="text-dld-white">
                {formatValue(metrics.votes)}
              </Text>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};

export default SpeakerCardTopic;

