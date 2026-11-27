"use client";

import { OnboardingFlow, type StepId } from "@/app/_shared/onboarding/OnboardingFlow";
import type { FlowPurpose, OnboardingMethod } from "@/app/_shared/onboarding/trigger";
import { LazyToaster } from "./LazyToaster";

/**
 * The App Router onboarding flow with the shadcn toaster it reports upload errors
 * through. Loaded by `OnboardingLauncher` via next/dynamic, never in first-load JS.
 *
 * No className override: the flow's own `z-[200]` has to clear the nominate
 * modal's `z-[100]`; a "z-50" here sank it underneath (production #495).
 */
export function OnboardingHost(props: { method: OnboardingMethod | null; initialStep: StepId; purpose: FlowPurpose; onDone: () => void }) {
  return (
    <>
      <OnboardingFlow {...props} />
      <LazyToaster />
    </>
  );
}
