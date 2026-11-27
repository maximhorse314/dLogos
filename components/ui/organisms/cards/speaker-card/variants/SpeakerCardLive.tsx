import * as React from "react";
import Image from "next/image";
import { cn } from "utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { AvatarGroup } from "@/components/ui/molecules/avatar-group/AvatarGroup";
import { BaseSpeakerCardProps } from "../SpeakerCard.types";
import { CardImage } from "@/types/ui/card";
import SpeakerCardSimple from "./SpeakerCardSimple";
import { getSizeClass, getSizeValues } from "../utils/imageSizeClasses";

export interface SpeakerCardLiveProps extends Omit<BaseSpeakerCardProps, "secondaryTitle" | "secondaryImage"> {
  secondaryTitle?: string;
  secondaryImage?: CardImage;
  logo?: CardImage & { width?: number; height?: number };
  speakerPodcastSideBySide?: boolean;
  fansInfo?: {
    fans: Array<{
      src: string;
      alt: string;
      name?: string;
    }>;
    label: string;
  };
  renderMetric?: () => React.ReactNode;
}

export const SpeakerCardLive: React.FC<SpeakerCardLiveProps> = ({
  title,
  primaryImage,
  secondaryTitle,
  secondaryImage,
  metric,
  badge,
  logo,
  speakerPodcastSideBySide = false,
  fansInfo,
  className,
  renderMetric,
}) => {
  const primarySizeClass = getSizeClass(primaryImage.size, "xl");
  const primarySizeValues = getSizeValues(primaryImage.size, "xl");
  const secondarySizeClass = getSizeClass(secondaryImage?.size, "md");
  const secondarySizeValues = getSizeValues(secondaryImage?.size, "md");
  
  // Default formatter for metric values
  const formatValue = (value: number): string => {
    if (metric?.formatter) {
      return metric.formatter(value);
    }
    return value.toLocaleString();
  };
  return (
    <div
      className={cn(
        "lg:w-[440px] lg:h-[260px] w-full h-auto flex-shrink-0 relative rounded-2xl border border-dld-white/50 backdrop-blur-sm bg-dld-white/10 p-4 flex flex-col justify-between z-20",
        className
      )}
    >
      {/* Badge (Live indicator) */}
      {badge && (
        <div className="flex gap-2 lg:absolute top-4 right-4 self-end">
          {badge.icon && <Icon variant={badge.icon as any} />}
          <Text variant="bodyM" className="text-dld-amber uppercase">
            {badge.label}
          </Text>
        </div>
      )}

      {logo && (
        <div className="absolute top-4 right-4">
          <div className="w-10 h-10">
            <Image
              src={logo.src}
              alt={logo.alt}
              width={logo.width || 20}
              height={logo.height || 20}
              className="object-contain"
            />
          </div>
        </div>
      )}

      {/* Primary Entity (Speaker) Info */}
      <div className="flex gap-4 items-center">
        {speakerPodcastSideBySide ? (
          <div>
            {title && (
              <Text variant="bodyS" className="text-dld-white mb-2">
                {title} {secondaryTitle ? `on ${secondaryTitle}` : ""}
              </Text>
            )}
            {(secondaryImage?.src && primaryImage?.src && secondaryTitle) ? (
              <SpeakerCardSimple
                primaryImage={primaryImage}
                secondaryTitle={secondaryTitle}
                secondaryImage={secondaryImage}
                className="justify-start"
              />
            ) : null}
          </div>
        ) : (
          <>
            <div 
              className={cn(
                "rounded-full overflow-hidden relative after:absolute after:inset-0 after:bg-gradient-to-r after:from-dld-gold1 after:via-dld-gold2 after:to-dld-gold3 after:p-[2px] after:[mask:linear-gradient(rgb(var(--dld-white))_0_0)_content-box,linear-gradient(rgb(var(--dld-white))_0_0)] after:![mask-composite:exclude] after:rounded-full p-[5px]",
                primarySizeClass
              )}
            >
              <Image
                src={primaryImage.src}
                alt={primaryImage.alt}
                width={primarySizeValues.width}
                height={primarySizeValues.height}
                className="w-full h-full object-cover rounded-full"
              />
            </div>
            <div>
              <Text variant="h5" className="text-dld-white">
                {title}
              </Text>
              {secondaryTitle && (
                <Text variant="bodyM" className="text-dld-white/80">
                  on {secondaryTitle}
                </Text>
              )}
            </div>
          </>
        )}
      </div>

      {/* Metric and Secondary Image */}
      <div className="flex justify-between items-end md:mt-0 mt-4">
        {(metric && !renderMetric) ? (
          <div className="flex gap-2 items-center justify-between w-full">
            {fansInfo?.fans && fansInfo.fans.length > 0 && (
              <div className="flex flex-col gap-2">
                <AvatarGroup
                  avatars={fansInfo.fans.map((fan) => ({
                    src: fan.src,
                    alt: fan.alt,
                    name: fan.name,
                  }))}
                  max={fansInfo.fans.length}
                  size="xs"
                  variant="hexagon"
                  spacing="tight"
                  showCount={false}
                />
                <Text variant="bodyS" className="text-dld-white/80">
                  {fansInfo.label}
                </Text>
              </div>
            )}
            {/* Metric Card - Purple background with gold gradient number when fansInfo is present */}
            {fansInfo?.fans && fansInfo.fans.length > 0 ? (
              <div className="flex flex-col items-end">
                <Text variant="h2" className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent md:text-[48px] text-[24px]">
                  {formatValue(metric.value)}
                </Text>
                 <Text variant="bodyS" className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent mt-1">
                  {metric.label}
                </Text>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                {metric.icon && <Icon variant={metric.icon as any} className="w-8 h-8 text-dld-white" />}
                <div>
                  <Text as="span" variant="h4" className="text-dld-white flex items-center gap-2">
                    {formatValue(metric.value)}
                  </Text>
                  <Text as="span" variant="bodyM" className="text-dld-white/80">
                    {metric.label}
                  </Text>
                </div>
              </div>
            )}
          </div>
        ): null}

        {renderMetric?.()}

        {!(speakerPodcastSideBySide && secondaryImage?.src) && secondaryImage?.src ? (
          <div className={secondarySizeClass}>
            <Image
              src={secondaryImage.src}
              alt={secondaryTitle || ""}
              width={secondarySizeValues.width}
              height={secondarySizeValues.height}
              className="w-full h-full object-cover rounded-xl"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default SpeakerCardLive;

