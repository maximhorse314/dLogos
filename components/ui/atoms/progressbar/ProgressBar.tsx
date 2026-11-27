import React from "react";
import { cn } from "@/utils/utils";

export interface ProgressBarProps {
  /**
   * Progress value as a percentage (0-100)
   */
  value: number;
  /**
   * Maximum value (default: 100)
   */
  max?: number;
  /**
   * Height of the progress bar
   */
  height?: "sm" | "md" | "lg";
  /**
   * Color variant
   */
  variant?: "default" | "gold" | "purple" | "custom";
  /**
   * Custom gradient colors (for custom variant)
   */
  customColors?: {
    from: string;
    to: string;
  };
  /**
   * Show percentage text
   */
  showLabel?: boolean;
  /**
   * Custom label text
   */
  label?: string;
  /**
   * Additional CSS classes
   */
  className?: string;
  /**
   * Background color for the track
   */
  trackColor?: string;
}

const heightClasses = {
  sm: "h-1",
  md: "h-2", 
  lg: "h-3"
};

const gradientVariants = {
  default: "bg-gradient-to-r from-purple-600 to-yellow-400",
  gold: "bg-gradient-to-r from-amber-50 via-amber-200 via-yellow-200 to-amber-600",
  purple: "bg-gradient-to-r from-purple-600 to-purple-500",
  custom: "" // Will use customColors
};

export const ProgressBar: React.FC<ProgressBarProps> = ({
  value,
  max = 100,
  height = "md",
  variant = "default",
  customColors,
  showLabel = false,
  label,
  className,
  trackColor = "bg-gray-100"
}) => {
  // Calculate percentage
  const percentage = Math.min(Math.max((value / max) * 100, 0), 100);
  
  // Get gradient class
  const getGradientClass = () => {
    if (variant === "custom" && customColors) {
      return `bg-gradient-to-r from-[${customColors.from}] to-[${customColors.to}]`;
    }
    return gradientVariants[variant];
  };

  // Get display label
  const getLabel = () => {
    if (label) return label;
    if (showLabel) return `${Math.round(percentage)}%`;
    return null;
  };

  return (
    <div className={cn("w-full", className)}>
      {getLabel() && (
        <div className="flex justify-between items-center mb-2">
          <span className="text-sm font-medium text-gray-700">
            {getLabel()}
          </span>
        </div>
      )}
      <div className={cn(
        "w-full rounded-full overflow-hidden",
        trackColor,
        heightClasses[height]
      )}>
        <div 
          className={cn(
            "h-full rounded-full transition-all duration-500 ease-out",
            getGradientClass()
          )}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
};

export default ProgressBar;
