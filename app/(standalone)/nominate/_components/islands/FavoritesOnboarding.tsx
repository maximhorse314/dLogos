"use client";

import { createPortal } from "react-dom";
import { OnboardingFlow } from "@/app/_shared/onboarding/OnboardingFlow";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";

/**
 * The Favorites tab's "Pick your favorites": onboarding's favorites pickers alone
 * (podcasts, speakers, Done), the same door as the sidebar's "+" (this route has
 * no site shell to listen for it, so it mounts the flow itself). Portalled to the body with no className, so the
 * flow's own `z-[200]` clears the nominate page (the Pages fix that dropped the
 * layouts' `z-50` override). Loaded only when the CTA is pressed.
 */
export function FavoritesOnboarding({ onDone }: { onDone: () => void }) {
  return createPortal(
    <>
      <OnboardingFlow method={null} initialStep={2} purpose="favorites" onDone={onDone} />
      <LazyToaster />
    </>,
    document.body,
  );
}
