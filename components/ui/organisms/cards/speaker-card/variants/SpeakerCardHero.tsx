import * as React from "react";
import Image from "next/image";
import { cn } from "utils/utils";
import { Button } from "@/components/ui/atoms/button/Button";
import Text from "@/components/ui/atoms/typography/Text";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { BaseSpeakerCardProps } from "../SpeakerCard.types";
import { Link } from "@/components/ui/atoms/typography/Link";
import { getSizeClass, getSizeValues } from "../utils/imageSizeClasses";

export interface SpeakerCardHeroProps extends Pick<BaseSpeakerCardProps, "title" | "subtitle" | "description" | "primaryImage" | "secondaryTitle" | "secondaryImage" | "metric" | "action" | "className"> {}

export const SpeakerCardHero: React.FC<SpeakerCardHeroProps> = ({
  title,
  subtitle,
  description,
  primaryImage,
  secondaryTitle,
  secondaryImage,
  metric,
  action,
  className,
}) => {
  const secondarySizeClass = getSizeClass(secondaryImage.size, "2xl");
  const secondarySizeValues = getSizeValues(secondaryImage.size, "2xl");

  // Dead image_url (not just a missing one) still needs a fallback — Image's
  // `onError` only fires at render time, so a broken src is swapped for a
  // known-good local asset rather than left to render the browser's broken-icon.
  const [primarySrc, setPrimarySrc] = React.useState(primaryImage.src);
  React.useEffect(() => setPrimarySrc(primaryImage.src), [primaryImage.src]);
  const [secondarySrc, setSecondarySrc] = React.useState(secondaryImage.src);
  React.useEffect(() => setSecondarySrc(secondaryImage.src), [secondaryImage.src]);
  
  // Default formatter for metric values
  const formatValue = (value: number): string => {
    if (metric?.formatter) {
      return metric.formatter(value);
    }
    return value.toLocaleString();
  };
  return (
    <div className={cn(
      "relative",
      className
    )}>
      <div className="flex w-full h-full">
        <figure className="relative flex flex-col justify-between w-full h-full p-10">
          <div className="absolute inset-0 bg-dld-black/30 dark:bg-dld-black/40 z-20 rounded-2xl"></div>
          
          {/* Title and Description */}
          <div className="z-30">
            <Text variant="h4" className="text-white dark:text-dld-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
              {title}
            </Text>
            {subtitle && (
              <Text variant="bodyM" className="text-white/90 dark:text-dld-white/80 block drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
                {subtitle}
              </Text>
            )}
            {description && (
              <Text variant="bodyM" className="text-white/90 dark:text-dld-white/80 block drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
                {description}
              </Text>
            )}
          </div>
          
          {/* Secondary Image, Metric, and Action */}
          <div className="relative z-30 flex w-full items-end justify-between gap-2">
            <div className={cn("relative", secondarySizeClass)}>
              <Image
                src={secondarySrc}
                alt={secondaryTitle}
                width={secondarySizeValues.width}
                height={secondarySizeValues.height}
                className="w-full h-full text-white rounded-lg object-cover"
                onError={() => setSecondarySrc("/images/podcast_banner.png")}
              />
            </div>
            
            <div className="flex flex-col items-center gap-4">
              {metric && (
                <Text as='span' variant="linkS" className="text-white dark:text-dld-white flex items-center gap-2 drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
                  {metric.icon && <Icon variant={metric.icon as any} className="w-5 h-5" />}
                  {formatValue(metric.value)} {metric.label}
                </Text>
              )}
              
              {action && (action.url || action.onClick) && (
                action.onClick ? (
                  <Button
                    variant={action.variant || "primary"}
                    size="sm"
                    className="min-w-[100px]"
                    onClick={action.onClick}
                  >
                    {action.label}
                  </Button>
                ) : (
                  <Button
                    asChild
                    variant={action.variant || "primary"}
                    size="sm"
                    className="min-w-[100px]"
                  >
                    <Link href={action.url!}>
                      {action.label}
                    </Link>
                  </Button>
                )
              )}
            </div>
          </div>
          
          {/* Background Primary Image */}
          <Image
            src={primarySrc}
            alt={primaryImage.alt}
            fill
            sizes="(max-width: 768px) 100vw, 33vw"
            priority
            className="object-cover rounded-2xl z-10"
            onError={() => setPrimarySrc("/defaultProfile.jpg")}
          />
        </figure>
      </div>
    </div>
  );
};

export default SpeakerCardHero;
