import React from "react";
import { cn } from "@/utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { AvatarGroup } from "@/components/ui/molecules/avatar-group/AvatarGroup";
import { CommunityGrowthCardProps } from "./CommunityGrowthCard.types";

export const CommunityGrowthCard: React.FC<CommunityGrowthCardProps> = ({
  title,
  description,
  metrics,
  avatars,
  className,
}) => {
  const formatMetric = (metric: CommunityGrowthCardProps["metrics"][0]): string => {
    const formattedValue = metric.value.toLocaleString();
    return metric.prefix ? `${metric.prefix}${formattedValue}` : formattedValue;
  };

  return (
    <div className={cn("flex flex-col gap-6 bg-dld-darkGrey rounded-3xl md:p-12 p-6", className)}>
      {/* Header */}
      <div className="text-center">
        <Text variant="h5" className="text-dld-white">
          {title}
        </Text>
        <Text variant="bodyM" className="text-dld-white/80 mt-4">
          {description}
        </Text>
      </div>

      {/* Growth Icon */}
      <div className="flex justify-center py-4">
        <Icon variant="growth" className="w-40 h-40" />
      </div>

      {/* Avatar Group */}
      <div className="flex justify-center">
        <AvatarGroup
          avatars={avatars}
          max={5}
          size="md"
          variant="hexagon"
          spacing="normal"
          showCount={false}
        />
      </div>

      {/* Metrics */}
      <div className="flex flex-col justify-center gap-1">
        {metrics.map((metric, index) => (
          <div key={index} className="flex flex-col items-center gap-1">
            <Text variant="bodyM" className="text-dld-white/70">
              {formatMetric(metric)} {metric.label}
            </Text>
          </div>
        ))}
      </div>
    </div>
  );
};

export default CommunityGrowthCard;

