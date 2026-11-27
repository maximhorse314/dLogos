import React, { useState } from "react";
import { cn } from "@/utils/utils";
import { BaseSpeakerCardProps } from "../SpeakerCard.types";
import { AvatarGroup } from "@/components/ui/molecules/avatar-group/AvatarGroup";
import { ProgressBar } from "@/components/ui/atoms/progressbar/ProgressBar";
import { Button } from "@/components/ui/atoms/button/Button";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import Text from "@/components/ui/atoms/typography/Text";
import { Link } from "@/components/ui/atoms/typography/Link";
import { getSizeClass, getSizeValues } from "../utils/imageSizeClasses";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";

import Image from "next/image";
import { imageUrlOr } from "@/lib/images/renderable";
// Helper component for external images with fallback support
const ExternalImage: React.FC<{
  src: string;
  alt: string;
  width: number;
  height: number;
  className?: string;
  fallbackSrc?: string;
}> = ({ src, alt, width, height, className, fallbackSrc = "/images/default-avatar.png" }) => {
  // Keyed by src, so a new src is tried again.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasError = !!src && failedSrc === src;

  const handleError = () => {
    if (!hasError) {
      setFailedSrc(src);
    }
  };

  // next/image takes any https host (remotePatterns); `sizes` is the card's real
  // box so a 3000px source arrives at the width this actually paints.
  const finalSrc = hasError ? fallbackSrc : imageUrlOr(src, fallbackSrc);

  return (
    <Image
      src={finalSrc}
      alt={alt}
      width={width}
      height={height}
      sizes={`${width}px`}
      className={className}
      onError={handleError}
      style={{ objectFit: "cover" }}
    />
  );
};

export interface SpeakerCardTrendingProps extends Pick<BaseSpeakerCardProps, "title" | "subtitle" | "description" | "primaryImage" | "secondaryTitle" | "secondaryImage" | "metric" | "action" | "badge" | "avatarGroup" | "progress" | "className"> {}

export const SpeakerCardTrending: React.FC<SpeakerCardTrendingProps> = ({
  title,
  subtitle,
  description,
  primaryImage,
  secondaryTitle,
  secondaryImage,
  metric,
  action,
  badge,
  avatarGroup,
  progress,
  className,
}) => {
  // Default to 102px for Trending variant (between lg=96px and xl=112px)
  const primarySizeClass = getSizeClass(primaryImage.size, "size-[102px]");
  const primarySizeValues = getSizeValues(primaryImage.size || "size-[102px]", "xl");
  const secondarySizeClass = getSizeClass(secondaryImage.size, "size-[102px]");
  const secondarySizeValues = getSizeValues(secondaryImage.size || "size-[102px]", "xl");
  
  // Convert size class to width/height classes for responsive use (only for token sizes)
  const primarySizeValue = primarySizeClass.startsWith("size-") && !primarySizeClass.includes("[") ? primarySizeClass.replace("size-", "") : null;
  const secondarySizeValue = secondarySizeClass.startsWith("size-") && !secondarySizeClass.includes("[") ? secondarySizeClass.replace("size-", "") : null;
  
  // Default formatter for metric values
  const formatValue = (value: number): string => {
    if (metric?.formatter) {
      return metric.formatter(value);
    }
    if (value >= 1000) {
      return (value / 1000).toFixed(1).replace(".0", "") + "K";
    }
    return value.toLocaleString();
  };

  return (
    <div className={cn(
      "relative w-full border border-gray-200 bg-white shadow-sm",
      "dark:border-dld-white/50 dark:bg-dld-white/10 dark:backdrop-blur-sm dark:shadow-none",
      "rounded-2xl p-4 sm:p-6",
      className
    )}>
      {/* Badge (Trending indicator) */}
      {badge && (
        <div className="flex items-center justify-center gap-2 mb-3">
          {badge.icon && <Icon variant={badge.icon as any} className="w-4 h-4 text-dld-amber" />}
          <Text as="span" variant="linkS" className="text-dld-amber uppercase">
            {badge.label}
          </Text>
        </div>
      )}

      {/* Top Section - Title and Subtitle (like Standard) */}
      <div className="mb-4 flex flex-col gap-0.5 items-center justify-center">
        <Text variant="h5" className="text-gray-900 dark:text-dld-white truncate max-w-full text-center">
          {title}
        </Text>
        <Text variant="bodyM" className="text-gray-600 dark:text-dld-white/70 truncate max-w-full text-center">
          {subtitle || `on ${secondaryTitle}`}
        </Text>
      </div>

      {/* Middle Section - Images with BlinkerArrow */}
      <div className="flex items-center justify-center gap-4 mb-4 sm:mb-6">
        {/* Primary Image (Speaker) */}
        <div className="relative flex-shrink-0">
          <div 
            className={cn(
              "w-16 h-16 sm:w-20 sm:h-20",
              primarySizeValue ? `lg:w-${primarySizeValue} lg:h-${primarySizeValue}` : `lg:${primarySizeClass}`,
              "rounded-full overflow-hidden relative after:absolute after:inset-0 after:bg-gradient-to-r after:from-dld-gold1 after:via-dld-gold2 after:to-dld-gold3 after:p-[2px] after:[mask:linear-gradient(rgb(var(--dld-white))_0_0)_content-box,linear-gradient(rgb(var(--dld-white))_0_0)] after:![mask-composite:exclude] after:rounded-full p-[3px]"
            )}
          >
            <ExternalImage
              src={primaryImage.src}
              alt={primaryImage.alt}
              width={primarySizeValues.width}
              height={primarySizeValues.height}
              className="w-full h-full object-cover rounded-full"
              fallbackSrc="/images/default-avatar.png"
            />
          </div>
        </div>

        {/* BlinkerArrow in the middle */}
        <div className="flex-shrink-0">
          <BlinkerArrow size="md" duration={2000} />
        </div>

        {/* Secondary Image (Media/Podcast) */}
        <div className="relative flex-shrink-0">
          <div 
            className={cn(
              "w-16 h-16 sm:w-20 sm:h-20",
              secondarySizeValue ? `lg:w-${secondarySizeValue} lg:h-${secondarySizeValue}` : `lg:${secondarySizeClass}`,
              "rounded-lg overflow-hidden"
            )}
          >
            <ExternalImage
              src={secondaryImage.src}
              alt={secondaryTitle}
              width={secondarySizeValues.width}
              height={secondarySizeValues.height}
              className="w-full h-full object-cover"
              fallbackSrc="/images/fallback.png"
            />
          </div>
        </div>
      </div>

      {/* Metric and Progress */}
      {metric && (
        <div className="mb-4 sm:mb-6">
          <div className="flex items-center justify-between mb-2 sm:mb-3">
            <div>
              <Text variant="h5" className="sm:h4 text-gray-900 dark:text-dld-white">
                {formatValue(metric.value)}
              </Text>
              <Text variant="bodyS" className="text-gray-600 dark:text-dld-white/70">
                {metric.label}
              </Text>
            </div>
          </div>

          {/* Progress Bar */}
          {progress && (
            <ProgressBar
              value={progress.current}
              max={progress.max}
              height="sm"
              variant={progress.variant || "gold"}
              className="w-full"
            />
          )}
        </div>
      )}

      {/* Avatar Group */}
      {avatarGroup && avatarGroup.avatars.length > 0 && (
        <div className="flex items-center gap-2 sm:gap-3 mb-4 sm:mb-6">
          <AvatarGroup
            avatars={avatarGroup.avatars}
            max={avatarGroup.max || 5}
            size="sm"
            variant="hexagon"
            spacing="tight"
            showCount={false}
          />
          {avatarGroup.label && (
            <Text variant="bodyS" className="text-gray-600 dark:text-dld-white/70">
              {avatarGroup.label}
            </Text>
          )}
        </div>
      )}

      {/* Action Button — supports either url (renders Link) or onClick (renders button) */}
      {action && action.onClick && !action.url && (
        <Button
          variant={action.variant || "primaryDark"}
          className="w-full"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            action.onClick?.();
          }}
        >
          {action.label}
        </Button>
      )}
      {action && action.url && (
        <Button
          asChild
          variant={action.variant || "primaryDark"}
          className="w-full"
        >
          <Link href={action.url}>
            {action.label}
          </Link>
        </Button>
      )}
    </div>
  );
};

export default SpeakerCardTrending;
