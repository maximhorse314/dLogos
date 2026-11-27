import { CheckCircle } from "lucide-react";
import { Text } from "@/components/ui/atoms/typography/Text";
import { cn } from "@/utils/utils";

export interface Step {
  label: string;
  completed: boolean;
  active: boolean;
}

export interface SubStep {
  label: string;
  done: boolean;
}

export interface MultiStepProgressProps {
  steps: Step[];
  subSteps?: SubStep[];
  className?: string;
  /** Callback when a step is clicked. Receives the step index (0-based). */
  onStepClick?: (stepIndex: number) => void;
  /** When true, allows clicking on steps ahead of the current active step (for forward navigation). Completed steps are always clickable when onStepClick is provided. */
  allowForwardNavigation?: boolean;
}

export function MultiStepProgress({ steps, subSteps, className, onStepClick, allowForwardNavigation = false }: MultiStepProgressProps) {
  // Find the current active step index
  const activeStepIndex = steps.findIndex(s => s.active);

  const handleStepClick = (index: number, step: Step) => {
    if (!onStepClick) return;
    
    // Allow clicking on completed steps (to go back)
    if (step.completed) {
      onStepClick(index);
      return;
    }
    
    // Allow clicking on any step (including future steps) when forward navigation is enabled
    if (allowForwardNavigation && index !== activeStepIndex) {
      onStepClick(index);
    }
  };

  return (
    <div className={cn("mb-8", className)}>
      {/* Main Steps Row */}
      <div className="flex items-center justify-center gap-0">
        {steps.map((step, index) => {
          // Clickable if: completed step OR (forward nav enabled AND not the current active step)
          const isClickable = onStepClick && (
            step.completed || 
            (allowForwardNavigation && index !== activeStepIndex)
          );
          
          return (
            <div key={step.label} className="flex items-center">
              <div className="flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => handleStepClick(index, step)}
                  disabled={!isClickable}
                  className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold transition-all",
                    step.completed
                      ? "bg-green-500 text-white"
                      : step.active
                        ? "bg-primary text-primary-foreground animate-step-pulse"
                        : "bg-primary/20 text-primary/50",
                    isClickable && "cursor-pointer hover:bg-primary hover:scale-105",
                    !isClickable && "cursor-default"
                  )}
                >
                  {step.completed ? <CheckCircle className="w-4 h-4" /> : index + 1}
                </button>
                <Text 
                  variant="bodyS" 
                  className={cn(
                    "mt-1.5 font-medium",
                    step.active || step.completed 
                      ? "text-foreground" 
                      : "text-muted-foreground"
                  )}
                >
                  {step.label}
                </Text>
              </div>
              {index < steps.length - 1 && (
                <div className={cn(
                  "w-12 sm:w-20 h-0.5 mx-2 sm:mx-3 -mt-4 rounded-full transition-colors",
                  step.completed ? "bg-green-500" : "bg-primary/20"
                )} />
              )}
            </div>
          );
        })}
      </div>
      
      {/* Active Step Sub-progress */}
      {subSteps && subSteps.length > 0 && (
        <div className="flex items-center justify-center gap-3 mt-4">
          {subSteps.map((item, i) => (
            <div key={item.label} className="flex items-center gap-3">
              <span className={cn(
                "text-xs flex items-center gap-1.5",
                item.done ? "text-foreground" : "text-muted-foreground"
              )}>
                <div className={cn(
                  "w-1.5 h-1.5 rounded-full",
                  item.done ? "bg-primary" : "bg-primary/30"
                )} />
                {item.label}
              </span>
              {i < subSteps.length - 1 && (
                <span className="text-muted-foreground/50">·</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
