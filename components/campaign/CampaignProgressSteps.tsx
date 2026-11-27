import { Check } from "lucide-react";
import type { CampaignFlowStep } from "@/interfaces/campaign";

interface CampaignProgressStepsProps {
  currentStep: CampaignFlowStep;
  showTitle?: boolean;
  compact?: boolean;
}

const STEPS: { key: CampaignFlowStep; label: string }[] = [
  { key: "sign", label: "Sign" },
  // { key: "chip-in", label: "Chip In" }, // Commented out - may reuse for future campaigns
  { key: "voice", label: "Voice" },
  { key: "spread", label: "Spread" },
];

// Post-sign steps (4 steps: Sign → Share → Spread → Voice)
const POST_SIGN_STEPS: { key: CampaignFlowStep; label: string }[] = [
  { key: "sign", label: "Sign" },
  { key: "share", label: "Share" },
  { key: "spread", label: "Spread" },
  { key: "voice", label: "Voice" },
];

const STEP_ORDER: Record<CampaignFlowStep, number> = {
  sign: 0,
  "chip-in": 0, // Keep for type compatibility but maps to sign (skipped)
  voice: 1,
  spread: 2,
  share: 3, // Share exists but not shown in stepper
};

// Post-sign order (0-indexed for 4 steps: Sign → Share → Spread → Voice)
// "sign" is always index 0 and always completed since user has already signed
const POST_SIGN_STEP_ORDER: Record<CampaignFlowStep, number> = {
  sign: 0,
  "chip-in": 0, // Keep for type compatibility but maps to sign (skipped)
  share: 1,
  spread: 2,
  voice: 3,
};

export function CampaignProgressSteps({
  currentStep,
  showTitle = true,
  compact = false,
}: CampaignProgressStepsProps) {
  const currentStepIndex = STEP_ORDER[currentStep];

  return (
    <div className={compact ? "py-3" : "py-4 px-4"}>
      {showTitle && (
        <p className="font-dm-sans text-sm text-gray-600 text-center mb-3">
          Complete your support
        </p>
      )}
      <div className="flex items-center justify-center">
        {STEPS.map((step, index) => {
          const isCompleted = index < currentStepIndex;
          const isCurrent = index === currentStepIndex;
          const isFuture = index > currentStepIndex;

          return (
            <div key={step.key} className="flex items-center">
              {/* Step indicator */}
              <div className="flex flex-col items-center">
                <div
                  className={`
                    w-8 h-8 rounded-full flex items-center justify-center
                    transition-all duration-200
                    ${
                      isCompleted
                        ? "bg-purple-600 text-white"
                        : isCurrent
                        ? "border-2 border-purple-600 text-purple-600 bg-white"
                        : "border-2 border-gray-300 text-gray-400 bg-white"
                    }
                  `}
                >
                  {isCompleted ? (
                    <Check className="w-4 h-4" strokeWidth={3} />
                  ) : (
                    <span className="font-author text-sm font-semibold">{index + 1}</span>
                  )}
                </div>
                {/* Label - hidden on very small screens if compact */}
                <span
                  className={`
                    font-author text-xs mt-1 whitespace-nowrap
                    ${compact ? "hidden sm:block" : ""}
                    ${
                      isCompleted
                        ? "text-purple-600"
                        : isCurrent
                        ? "text-purple-600 font-semibold"
                        : "text-gray-400"
                    }
                  `}
                >
                  {step.label}
                </span>
              </div>

              {/* Connector line */}
              {index < STEPS.length - 1 && (
                <div
                  className={`
                    w-6 sm:w-10 md:w-16 h-0.5 mx-1 sm:mx-2
                    transition-colors duration-200
                    ${index < currentStepIndex ? "bg-purple-600" : "bg-gray-300"}
                  `}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CampaignProgressStepsCompact({
  currentStep,
  onStepClick,
}: {
  currentStep: CampaignFlowStep;
  onStepClick?: (step: CampaignFlowStep) => void;
}) {
  const currentStepIndex = POST_SIGN_STEP_ORDER[currentStep];

  const handleClick = (step: CampaignFlowStep, index: number) => {
    // Allow clicking on any step except "sign" (index 0) and current step
    if (index > 0 && index !== currentStepIndex && onStepClick) {
      onStepClick(step);
    }
  };

  return (
    <div className="flex items-center justify-center gap-1 py-3">
      {POST_SIGN_STEPS.map((step, index) => {
        const isCompleted = index < currentStepIndex;
        const isCurrent = index === currentStepIndex;
        // Allow clicking on any step except "sign" (index 0) and current step
        const isClickable = index > 0 && index !== currentStepIndex && !!onStepClick;

        return (
          <div key={step.key} className="flex items-center gap-1">
            {/* Step circle */}
            <button
              type="button"
              onClick={() => handleClick(step.key, index)}
              className={`flex flex-col items-center ${isClickable ? "cursor-pointer" : "cursor-default"}`}
            >
              <div
                className={`
                  w-7 h-7 rounded-full flex items-center justify-center
                  text-xs font-medium transition-all duration-200
                  ${
                    isCompleted
                      ? "bg-purple-600 text-white"
                      : isCurrent
                      ? "border-2 border-purple-600 text-purple-600 bg-white dark:bg-gray-950"
                      : "border border-gray-300 dark:border-gray-600 text-gray-400 bg-white dark:bg-gray-950"
                  }
                  ${isClickable ? "hover:ring-2 hover:ring-purple-300 hover:ring-offset-1 dark:hover:ring-offset-gray-950" : ""}
                `}
              >
                {isCompleted ? (
                  <Check className="w-3.5 h-3.5" strokeWidth={3} />
                ) : (
                  index + 1
                )}
              </div>
              {/* Label */}
              <span
                className={`
                  font-author text-[10px] mt-1 font-medium
                  ${
                    isCompleted || isCurrent
                      ? "text-purple-600 dark:text-purple-400"
                      : "text-gray-400 dark:text-gray-500"
                  }
                `}
              >
                {step.label}
              </span>
            </button>
            {/* Connector */}
            {index < POST_SIGN_STEPS.length - 1 && (
              <div
                className={`w-8 h-0.5 mb-4 ${
                  index < currentStepIndex
                    ? "bg-purple-600"
                    : "bg-gray-200 dark:bg-gray-700"
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
