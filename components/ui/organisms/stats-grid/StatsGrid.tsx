import React from "react";
import { cn } from "@/utils/utils";
import { MetricCard } from "@/components/ui/molecules/cards/metric-card/MetricCard";
import { StatsGridProps } from "./StatsGrid.types";

export const StatsGrid: React.FC<StatsGridProps> = ({
  stats,
  className,
  itemClassName,
}) => {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-4 w-full",
        className
      )}
    >
      {stats.map((stat, index) => (
        <MetricCard
          key={index}
          icon={stat.icon}
          value={stat.value}
          label={stat.label}
          className={itemClassName}
        />
      ))}
    </div>
  );
};

export default StatsGrid;

