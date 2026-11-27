"use client";

import { useEffect } from "react";
import { adoptAuthParam } from "@/app/_shared/onboarding/trigger";
import { initPosthog } from "@/app/_shared/analytics/initPosthog";

/**
 * The side effects of a full-screen play page (/spin, /swipe), which has no site chrome: PostHog's
 * lazy init (the pull, pass and share events), and adopting an X / Google sign-up's `?auth=` as a
 * pending onboarding that opens on the next page with the shell (as the nominate flow does).
 * Renders nothing. No theme provider: /spin sets its own dark arena and /swipe is light.
 */
export function PlayPageEffects() {
  useEffect(() => adoptAuthParam(), []);
  useEffect(() => void initPosthog(), []);
  return null;
}
