"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import ex from "@/app/_shared/styles/explore.module.css";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { KOL_FAVORITES_UPDATED_EVENT, PODCAST_FAVORITES_UPDATED_EVENT } from "@/constants/favoritesEvents";
import { captureEvent } from "@/utils/analytics";
import { FAVORITES_PROMPT } from "./copy";
import { MarkFan } from "./marks";
import { dismissPrompt, openFavoritesOnboarding, type FavoritesPromptSurface } from "./promptRules";
import s from "./favoritesPrompt.module.css";

/**
 * The band where the server already decided it (the fan's own profile, whose viewer hole knows
 * they follow nothing and have not said "Not now"), so it is in the page's HTML in its place.
 * Picking favourites (the onboarding it opens) answers it: it hides and is remembered as
 * dismissed, since the page's lists stay as old as its cache for a few minutes.
 */
export function FavoritesPromptShown({ surface, profileId }: { surface: FavoritesPromptSurface; profileId: string }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    captureEvent(ANALYTICS_EVENTS.onboarding.favoritesPromptShown, { surface });
    const answered = () => {
      dismissPrompt(profileId);
      setHidden(true);
    };
    window.addEventListener(PODCAST_FAVORITES_UPDATED_EVENT, answered);
    window.addEventListener(KOL_FAVORITES_UPDATED_EVENT, answered);
    return () => {
      window.removeEventListener(PODCAST_FAVORITES_UPDATED_EVENT, answered);
      window.removeEventListener(KOL_FAVORITES_UPDATED_EVENT, answered);
    };
  }, [surface, profileId]);
  return hidden ? null : <PromptBand surface={surface} profileId={profileId} onDismissed={() => setHidden(true)} />;
}

/** The band: what it says, its button and "Not now" (both doors, `./FavoritesPrompt` and the one below). */
export function PromptBand({ surface, profileId, onDismissed }: { surface: FavoritesPromptSurface; profileId: string; onDismissed: () => void }) {
  return (
    <div className={ex.container}>
      <section className={s.prompt} aria-labelledby={`favorites-prompt-${surface}`} data-favorites-prompt={surface}>
        <MarkFan spacer="bg-[var(--raised)]" className={s.marks} />
        <div className={s.text}>
          <p className={s.eyebrow}>{FAVORITES_PROMPT.eyebrow}</p>
          <h2 id={`favorites-prompt-${surface}`} className={s.title}>
            {FAVORITES_PROMPT.title}
          </h2>
          <p className={s.line}>{FAVORITES_PROMPT.line}</p>
        </div>
        <div className={s.actions}>
          <button
            type="button"
            className={`${ex.btn} ${ex.btnPrimary}`}
            onClick={() => {
              captureEvent(ANALYTICS_EVENTS.onboarding.favoritesPromptClicked, { surface });
              openFavoritesOnboarding();
            }}
            data-favorites-prompt-open
          >
            {FAVORITES_PROMPT.cta}
          </button>
        </div>
        <button
          type="button"
          className={s.close}
          aria-label="Not now"
          onClick={() => {
            captureEvent(ANALYTICS_EVENTS.onboarding.favoritesPromptDismissed, { surface });
            dismissPrompt(profileId);
            onDismissed();
          }}
          data-favorites-prompt-dismiss
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </section>
    </div>
  );
}
