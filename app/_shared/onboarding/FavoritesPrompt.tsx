"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { useAuthState } from "@/hooks/useAuthState";
import { captureEvent } from "@/utils/analytics";
import { useFollowsAnyone } from "../favorites/hooks";
import { PromptBand } from "./FavoritesPromptBand";
import {
  shouldShowFavoritesPrompt,
  wasPromptDismissed,
  type FavoritesPromptSurface,
} from "./promptRules";

const noSubscribe = () => () => {};
/** Hidden on the server and through hydration; the browser's own answer after. */
const hiddenOnServer = () => true;

/**
 * "Pick your favorites": a band for a signed-in fan who follows no podcast and no speaker
 * (`./promptRules`). Its button opens onboarding at the podcast picker over the page
 * (`OnboardingLauncher`); "Not now" hides it for this account in this browser. It draws nothing
 * until the follow lists answer, so nobody is told they follow nothing while the read is out.
 */
export function FavoritesPrompt({ surface }: { surface: FavoritesPromptSurface }) {
  const { userInfo } = useAuthState();
  const profileId = userInfo?.id ?? null;
  const follows = useFollowsAnyone();
  const storedDismissal = useSyncExternalStore(
    noSubscribe,
    () => (profileId ? wasPromptDismissed(profileId) : true),
    hiddenOnServer,
  );
  const [dismissedNow, setDismissedNow] = useState(false);
  const show = shouldShowFavoritesPrompt({ profileId, follows, dismissed: storedDismissal || dismissedNow });

  const seen = useRef(false);
  useEffect(() => {
    if (!show || seen.current) return;
    seen.current = true;
    captureEvent(ANALYTICS_EVENTS.onboarding.favoritesPromptShown, { surface });
  }, [show, surface]);

  if (!show || !profileId) return null;
  return <PromptBand surface={surface} profileId={profileId} onDismissed={() => setDismissedNow(true)} />;
}
