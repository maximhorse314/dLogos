"use client";

import React from "react";
import { Check } from "lucide-react";

interface ProgressStepperProps {
  currentStep: number;
  onRallyClick?: () => void;
}

const steps = [
  { number: 1, label: "Vote" },
  { number: 2, label: "Shape" },
  { number: 3, label: "Rally" },
];

export function ProgressStepper({ currentStep, onRallyClick }: ProgressStepperProps) {
  return (
    <div className="flex items-center justify-center gap-1">
      {steps.map((step, index) => {
        const isRallyStep = step.number === 3;
        const isClickable = isRallyStep && onRallyClick;

        return (
          <React.Fragment key={step.number}>
            <button
              type="button"
              onClick={isClickable ? onRallyClick : undefined}
              disabled={!isClickable}
              className={`flex items-center gap-1.5 ${isClickable ? "cursor-pointer hover:opacity-80" : "cursor-default"}`}
            >
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold transition-all ${
                  step.number === currentStep
                    ? "bg-dld-violet text-white"
                    : step.number < currentStep
                    ? "bg-green-500 text-white"
                    : "bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400"
                }`}
              >
                {step.number < currentStep ? <Check className="w-3.5 h-3.5" /> : step.number}
              </div>
              <span className={`text-xs font-medium ${
                step.number === currentStep
                  ? "text-gray-900 dark:text-white"
                  : step.number < currentStep
                  ? "text-green-600 dark:text-green-400"
                  : "text-gray-400 dark:text-gray-500"
              }`}>
                {step.label}
              </span>
            </button>
            {index < steps.length - 1 && (
              <div className={`w-4 h-0.5 mx-1 ${step.number < currentStep ? "bg-green-500" : "bg-gray-200 dark:bg-gray-700"}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

