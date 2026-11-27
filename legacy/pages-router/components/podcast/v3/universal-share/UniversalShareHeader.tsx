import { X, ChevronLeft } from "lucide-react";
import { UniversalShareStepper } from "./UniversalShareStepper";

interface HeaderProps {
  currentStep: "vote" | "shape" | "rally";
  completedSteps: Set<string>;
  title: string;
  subtitle: string;
  onClose: () => void;
  onBack?: () => void;
  onStepClick?: (step: "vote" | "shape" | "rally") => void;
  showStepper?: boolean;
}

export function UniversalShareHeader({
  currentStep,
  completedSteps,
  title,
  subtitle,
  onClose,
  onBack,
  onStepClick,
  showStepper = true,
}: HeaderProps) {
  return (
    <div className="relative px-5 pt-5 pb-3">
      {/* Back button — mobile only; desktop relies on the clickable stepper */}
      {onBack && (
        <button
          onClick={onBack}
          aria-label="Back"
          className="sm:hidden absolute top-4 left-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors p-1"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      )}
      {/* Close button — top right of card */}
      <button
        onClick={onClose}
        className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors p-1"
      >
        <X className="w-4 h-4" />
      </button>

      {/* Stepper — compact, centered wayfinding */}
      {showStepper && (
        <div className="flex justify-center pt-1 pb-4">
          <UniversalShareStepper
            currentStep={currentStep}
            completedSteps={completedSteps}
            onStepClick={onStepClick}
          />
        </div>
      )}

      {/* Title — dominant element (hidden when empty so success states can own their own hero copy) */}
      {title && (
        <h3 className={`font-author font-bold text-xl text-gray-900 dark:text-white ${!showStepper ? "pt-6" : ""}`}>
          {title}
        </h3>
      )}
      {subtitle && (
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{subtitle}</p>
      )}
    </div>
  );
}
