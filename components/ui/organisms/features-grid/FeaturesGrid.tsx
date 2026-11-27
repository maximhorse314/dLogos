import React from "react";
import { cn } from "@/utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { FeaturesGridProps } from "./FeaturesGrid.types";

export const FeaturesGrid: React.FC<FeaturesGridProps> = ({
  features,
  className,
}) => {
  return (
    <div className={cn("flex flex-col gap-12", className)}>
      {/* Features Grid - 2x2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
        {features.map((feature, index) => (
          <div key={index} className="flex">
            {feature}
          </div>
        ))}
      </div>
    </div>
  );
};

export default FeaturesGrid;

