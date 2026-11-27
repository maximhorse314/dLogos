import React from "react";
import Image from "next/image";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { cn } from "@/utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { PodcasterCardProps } from "../PodcasterCard.types";

export interface PodcasterCardStandardProps extends Omit<PodcasterCardProps, "variant"> {
  variant?: "standard" | "simple";
}

// Default formatter for metric values
const formatValue = (value: number, formatter?: (value: number) => string): string => {
  if (formatter) {
    return formatter(value);
  }
  return value.toLocaleString();
};

// Determine size based on variant
// Extract numeric size from string format or use defaults
const getNumericSize = (defaultSize: { width: number; height: number }, size?: string): { width: number; height: number } => {
  if (!size) return defaultSize;
  // Extract numeric value from Tailwind arbitrary format (e.g., "size-[210px]" -> 210)
  const match = size.match(/\[(\d+)px\]/);
  if (match) {
    const value = parseInt(match[1], 10);
    return { width: value, height: value };
  }
  // If it's a token, map to numeric values
  const tokenMap: Record<string, { width: number; height: number }> = {
    xs: { width: 48, height: 48 },
    sm: { width: 64, height: 64 },
    md: { width: 80, height: 80 },
    lg: { width: 96, height: 96 },
    xl: { width: 112, height: 112 },
    "2xl": { width: 144, height: 144 },
    "3xl": { width: 160, height: 160 },
  };
  return tokenMap[size] || defaultSize;
};

export const PodcasterCardStandard: React.FC<PodcasterCardStandardProps> = ({
  className,
  title,
  image,
  metric,
  secondaryMetric,
  displayMetric = true,
  variant = "standard",
}) => {
  const imageSize = variant === "simple" 
    ? { width: 96, height: 96 }
    : getNumericSize({ width: 210, height: 210 }, image.size);

  return (
    <div className={cn("flex flex-col items-center", className)}>
      <figure className="flex flex-col items-center">
        {/* Podcast Cover Art */}
        <div 
          className={cn(
            "relative rounded-lg overflow-hidden",
            variant === "simple" ? "w-24 h-24" : "w-[210px] h-[210px]"
          )}
          style={{
            width: imageSize.width,
            height: imageSize.height
          }}
        >
          <Image
            src={image.src}
            alt={image.alt}
            fill
            className="object-cover"
          />
        </div>

        {/* Podcast Title - Only show in standard variant */}
        {variant === "standard" && (
          <figcaption className="pt-4 pb-2">
            <Text variant="h6" className="text-gray-900 dark:text-dld-white text-center">
              {title}
            </Text>
          </figcaption>
        )}
      </figure>

      {/* Metrics Container */}
      {displayMetric && (metric || secondaryMetric) && (
        <div className={cn(
          "flex flex-col items-center gap-1",
          variant === "simple" ? "mt-2" : ""
        )}>
          {/* Primary Metric Display */}
          {metric && (
            <div className="flex items-center space-x-2">
              {(metric.showIcon !== false && metric.icon) && (
                <Icon 
                  variant={metric.icon as any} 
                  className={cn(
                    "text-gray-600 dark:text-dld-white",
                    variant === "simple" ? "w-4 h-4" : "w-5 h-5"
                  )} 
                />
              )}
              <Text 
                as="span" 
                variant="caption" 
                className={cn(
                  "text-gray-600 dark:text-dld-white",
                  variant === "simple" ? "text-xs" : ""
                )}
              >
                {formatValue(metric.value, metric.formatter)} {metric.label}
              </Text>
            </div>
          )}

          {/* Secondary Metric Display */}
          {secondaryMetric && (
            <div className="flex items-center space-x-2">
              {(secondaryMetric.showIcon !== false && secondaryMetric.icon) && (
                <Icon 
                  variant={secondaryMetric.icon as any} 
                  className={cn(
                    "text-gray-600 dark:text-dld-white",
                    variant === "simple" ? "w-4 h-4" : "w-5 h-5"
                  )}
                />
              )}
              <Text 
                as="span" 
                variant="caption" 
                className={cn(
                  "text-gray-600 dark:text-dld-white",
                  variant === "simple" ? "text-xs" : ""
                )}
              >
                {formatValue(secondaryMetric.value, secondaryMetric.formatter)} {secondaryMetric.label}
              </Text>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default PodcasterCardStandard;

