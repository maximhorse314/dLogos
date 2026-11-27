import React from "react";
import { cn } from "@/utils/utils";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import Text from "@/components/ui/atoms/typography/Text";
import { MetricCardProps } from "./MetricCard.types";

export const MetricCard: React.FC<MetricCardProps> = ({
  icon,
  value,
  label,
  className,
}) => {
  const formatValue = (val: number): string => {
    return val.toLocaleString();
  };

  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 p-6 rounded-2xl border border-dld-white/50 backdrop-blur-sm bg-dld-white/10",
        className
      )}
    >
      {/* Icon */}
      <Icon
        variant={icon as any}
        className="w-8 h-8 text-dld-gold1"
      />

      {/* Value */}
      <Text
        as="span"
        variant="h3"
        className="bg-gradient-to-r from-dld-gold2 to-dld-gold3 bg-clip-text text-transparent"
      >
        {formatValue(value)}
      </Text>

      {/* Label */}
      <Text variant="bodyS" className="text-dld-white/70 text-center">
        {label}
      </Text>
    </div>
  );
};

export default MetricCard;

