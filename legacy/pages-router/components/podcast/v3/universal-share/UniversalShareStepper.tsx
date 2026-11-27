import React from "react";
import { Check } from "lucide-react";
import { cn } from "@/utils/utils";

type StepGroup = "vote" | "shape" | "rally";

interface StepperProps {
  currentStep: StepGroup;
  completedSteps: Set<string>;
  onStepClick?: (step: StepGroup) => void;
}

export function UniversalShareStepper({ currentStep, completedSteps, onStepClick }: StepperProps) {
  // P5: one set of steps. The pledge variant swapped the middle pip wholesale, which is the
  // visible half of the mutual exclusion -- enabling pledging replaced Shape with Pledge
  // rather than adding a step.
  const steps: { id: StepGroup; label: string }[] = [
    { id: "vote", label: "Vote" },
    { id: "shape", label: "Shape" },
    { id: "rally", label: "Rally" },
  ];

  const canNavigate = (stepId: StepGroup) => {
    if (stepId === "vote") return true;
    if (stepId === "shape") return completedSteps.has("vote");
    if (stepId === "rally") return completedSteps.has("shape");
    return false;
  };

  const isStepCompleted = (stepId: StepGroup) => {
    return completedSteps.has(stepId);
  };

  return (
    <div className="flex items-center gap-3">
      {steps.map((step, index) => {
        const isCompleted = isStepCompleted(step.id);
        const isActive = step.id === currentStep;
        const clickable = canNavigate(step.id) && onStepClick && !isActive;
        const prevStepCompleted = index > 0 && isStepCompleted(steps[index - 1].id);

        return (
          <React.Fragment key={step.id}>
            {index > 0 && (
              <div className={cn(
                "w-6 h-0.5 rounded-full transition-colors duration-300",
                prevStepCompleted ? "bg-green-500" : "bg-gray-200 dark:bg-white/10"
              )} />
            )}
            <button
              type="button"
              onClick={() => clickable && onStepClick(step.id)}
              disabled={!clickable}
              className={cn(
                "flex items-center gap-1.5 group",
                clickable && "cursor-pointer"
              )}
            >
              {isCompleted ? (
                <div className="w-3.5 h-3.5 rounded-full bg-green-500/15 flex items-center justify-center">
                  <Check className="w-2.5 h-2.5 text-green-600 dark:text-green-400" strokeWidth={3} />
                </div>
              ) : (
                <div className={cn(
                  "w-1.5 h-1.5 rounded-full transition-all duration-200",
                  isActive
                    ? "bg-gray-900 dark:bg-white"
                    : "bg-gray-300 dark:bg-white/20",
                  clickable && "group-hover:bg-gray-400 dark:group-hover:bg-white/40"
                )} />
              )}
              <span className={cn(
                "text-xs font-medium tracking-wide transition-colors",
                isActive
                  ? "text-gray-900 dark:text-white"
                  : isCompleted
                    ? "text-green-600 dark:text-green-400"
                    : "text-gray-400 dark:text-white/30",
                clickable && "group-hover:text-gray-600 dark:group-hover:text-white/50"
              )}>
                {step.label}
              </span>
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );
}
