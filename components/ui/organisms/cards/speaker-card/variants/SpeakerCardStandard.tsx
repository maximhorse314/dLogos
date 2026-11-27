import * as React from "react";
import Image from "next/image";
import { cn } from "utils/utils";
import { Button } from "@/components/ui/atoms/button/Button";
import Text from "@/components/ui/atoms/typography/Text";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { BaseSpeakerCardProps } from "../SpeakerCard.types";
import { Link } from "@/components/ui/atoms/typography/Link";
import { AvatarGroup } from "@/components/ui/molecules/avatar-group/AvatarGroup";
import { getSizeClass, getSizeValues } from "../utils/imageSizeClasses";

export interface SpeakerCardStandardProps extends Pick<BaseSpeakerCardProps, "title" | "subtitle" | "description" | "primaryImage" | "secondaryTitle" | "secondaryImage" | "metric" | "action" | "avatarGroup" | "className"> {}

export const SpeakerCardStandard: React.FC<SpeakerCardStandardProps> = ({
  title,
  subtitle,
  description,
  primaryImage,
  secondaryTitle,
  secondaryImage,
  metric,
  action,
  avatarGroup,
  className,
}) => {
  // Default to 140px (between xl=112px and 2xl=144px) for Standard variant
  const primarySizeClass = getSizeClass(primaryImage.size, "size-[140px]");
  const primarySizeValues = getSizeValues(primaryImage.size, "size-[140px]");
  const secondarySizeClass = getSizeClass(secondaryImage.size, "size-[140px]");
  const secondarySizeValues = getSizeValues(secondaryImage.size, "size-[140px]");
  
  // Convert size class to width/height classes for responsive use (only for token sizes, not arbitrary values)
  const primarySizeValue = primarySizeClass.startsWith("size-") && !primarySizeClass.includes("[") 
    ? primarySizeClass.replace("size-", "") 
    : null;
  const secondarySizeValue = secondarySizeClass.startsWith("size-") && !secondarySizeClass.includes("[")
    ? secondarySizeClass.replace("size-", "")
    : null;
  
  // Default formatter for metric values
  const formatValue = (value: number): string => {
    if (metric?.formatter) {
      return metric.formatter(value);
    }
    return value.toLocaleString();
  };
  return (
    <div className={cn(
      "relative bg-white dark:bg-dld-darkGrey rounded-2xl py-6 2xl:px-10 lg:px-6 px-6 flex flex-col items-center justify-center border border-gray-200 dark:border-transparent",
      className
    )}>
      {/* Top Section - Title and Description */}
      <div className="mb-6 flex flex-col gap-1 items-center justify-start">
        <Text variant="h5" className="text-gray-900 dark:text-dld-white">
          {title}
        </Text>
        {subtitle && (
          <Text variant="bodyM" className="text-gray-600 dark:text-dld-white/80 font-normal">
            {subtitle}
          </Text>
        )}
        {description && (
          <Text variant="bodyM" className="text-gray-600 dark:text-dld-white/80 font-normal">
            {description}
          </Text>
        )}
      </div>

      {/* Middle Section - Primary Image, Arrow, Secondary Image */}
      <div className="flex items-center justify-between gap-4 mb-8">
        {/* Primary Image (Speaker) */}
        <div className="relative">
          <div 
            className={cn(
              "rounded-full overflow-hidden relative after:absolute after:inset-0 after:bg-gradient-to-r after:from-dld-gold1 after:via-dld-gold2 after:to-dld-gold3 after:p-[2px] after:[mask:linear-gradient(rgb(var(--dld-white))_0_0)_content-box,linear-gradient(rgb(var(--dld-white))_0_0)] after:![mask-composite:exclude] after:rounded-full p-[5px]",
              "w-[102px] h-[102px]",
              primarySizeValue ? `lg:w-${primarySizeValue} lg:h-${primarySizeValue}` : `lg:${primarySizeClass}`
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
        </div>

        {/* Animated Arrow Separator */}
        <div className="flex items-center">
          <BlinkerArrow size="md" duration={4000} />
        </div>

        {/* Secondary Image (Media/Podcast) */}
        <div className="relative">
          <div
            className={cn(
              "rounded-xl p-[2px] flex-shrink-0 shadow-lg shadow-dld-violet/10",
              "w-[102px] h-[102px]",
              secondarySizeValue ? `lg:w-${secondarySizeValue} lg:h-${secondarySizeValue}` : `lg:${secondarySizeClass}`
            )}
            style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
          >
            <div className="w-full h-full rounded-[10px] p-[3px] bg-white dark:bg-[#0e0b16]">
              <Image
                src={secondaryImage.src}
                alt={secondaryTitle}
                width={secondarySizeValues.width}
                height={secondarySizeValues.height}
                className="w-full h-full object-cover rounded-lg"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Section - Dynamic based on metric or avatarGroup */}
      <div className="flex flex-col gap-4 items-center justify-between">
        {metric ? (
          <>
            {/* Metric Display */}
            <div className="flex items-center gap-2">
              {metric.icon && <Icon variant={metric.icon as any} className="w-5 h-5 text-gray-900 dark:text-dld-white" />}
              <Text variant="linkS" className="text-gray-900 dark:text-dld-white font-medium">
                {formatValue(metric.value)} {metric.label}
              </Text>
            </div>

            {/* Action Button - supports both URL and onClick */}
            {action && action.url && (
              <Button
                asChild
                variant={action.variant || "primary"}
                size="sm"
                className="min-w-[120px]"
              >
                <Link href={action.url} target={action.target} rel={action.target === "_blank" ? "noopener noreferrer" : undefined}>
                  {action.label}
                </Link>
              </Button>
            )}
            {action && !action.url && action.onClick && (
              <Button
                variant={action.variant || "primary"}
                size="sm"
                className="min-w-[120px]"
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            )}
          </>
        ) : null}

        {
          avatarGroup ? (
            <>
              {/* Avatar Group */}
              <AvatarGroup 
                avatars={avatarGroup.avatars} 
                max={avatarGroup.max || 5}
                size="md"
                className="mb-2"
                variant="hexagon"
              />
              
              {/* Avatar Label */}
              {avatarGroup.label && (
                <Text variant="bodyS" className="text-gray-600 dark:text-dld-white/70">
                  + {avatarGroup.label}
                </Text>
              )}
            </>
          )
          : null
        }
      </div>
    </div>
  );
};

export default SpeakerCardStandard;
