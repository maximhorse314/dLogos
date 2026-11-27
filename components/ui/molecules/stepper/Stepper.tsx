import React from "react";
import { cn } from "@/utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { Icon } from "@/components/ui/atoms/icons/Icon";

export interface Step {
  /**
   * Step number (1, 2, 3, etc.)
   */
  number: number;
  /**
   * Step label text
   */
  label: string;
}

export interface StepperProps {
  /**
   * Array of steps to display
   */
  steps: Step[];
  /**
   * Current active step number (1-indexed)
   */
  currentStep: number;
  /**
   * Additional CSS classes
   */
  className?: string;
  /**
   * Size variant
   */
  size?: "sm" | "md" | "lg";
  /**
   * Additional CSS classes for step labels
   */
  labelClassName?: string;
  /**
   * Additional CSS classes for the border
   */
  stepCircleClassName?: string;
  /**
   * Additional CSS classes for the steps
   */
  stepClassName?: string;
}

const sizeClasses = {
  sm: {
    circle: "w-8 h-8",
    text: "text-xs",
    gap: "gap-8",
  },
  md: {
    circle: "w-10 h-10",
    text: "text-sm",
    gap: "gap-8",
  },
  lg: {
    circle: "w-12 h-12",
    text: "text-base",
    gap: "gap-8",
  },
};

const sizeToLabelVariant = {
  sm: "bodyXS" as const,
  md: "bodyS" as const,
  lg: "bodyM" as const,
};

export const Stepper: React.FC<StepperProps> = ({
  steps,
  currentStep,
  className,
  size = "md",
  labelClassName,
  stepCircleClassName,
  stepClassName,
}) => {
  const sizeConfig = sizeClasses[size];
  const labelVariant = sizeToLabelVariant[size];

  return (
    <div className={cn("flex items-center", sizeConfig.gap, className)}>
      {steps.map((step, index) => {
        const isActive = step.number === currentStep;
        const isCompleted = step.number < currentStep;

        return (
          <React.Fragment key={step.number}>
            <div className="flex items-center gap-3">
              {/* Step Circle */}
              <div
                className={cn(
                  "rounded-full flex items-center justify-center font-medium transition-all duration-200",
                  sizeConfig.circle,
                  isActive
                    ? "bg-dld-violet text-white"
                    : isCompleted
                    ? "bg-gray-900 dark:bg-gray-800"
                    : "border-2 border-gray-900 dark:text-dld-white/40 text-dld-black"
                  , stepCircleClassName
                )}
              >
                <span className={cn(sizeConfig.text, stepClassName)}>
                  {isCompleted ? (
                    <Icon
                      variant="check2"
                      className={cn(
                        size === "sm" ? "w-[15px] h-[15px]" : size === "md" ? "w-5 h-5" : "w-6 h-6"
                      )}
                    />
                  ) : (
                    step.number
                  )}
                </span>
              </div>
              {/* Step Label */}
              <Text
                variant={labelVariant}
                className={cn(
                  isActive
                    ? "text-dld-black dark:text-dld-white"
                    : isCompleted
                    ? "text-gray-600 dark:text-dld-white/60"
                    : "text-gray-400 dark:text-dld-white/40",
                  labelClassName
                )}
              >
                {step.label}
              </Text>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};

export default Stepper;

