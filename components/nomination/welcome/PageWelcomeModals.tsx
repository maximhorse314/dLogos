"use client";

import React from "react";
import type { WelcomeModel, WelcomeVariant } from "./welcomeLogic";
import type { WelcomeActionId } from "./welcomeAnalytics";
import { WelcomeModal } from "./WelcomeModal";

/**
 * THE PODCAST AND SPEAKER PAGES' WELCOME (Brian, 2026-09-28): the welcome shell
 * (WelcomeModal.tsx) with each page's content, from pageWelcomeLogic.ts.
 *
 * A podcast page names the show and leaves the guest as the fan's pick: "Get the guests you want
 * on <show>", a "?" in the gold ring. A speaker page names the person and leaves the show:
 * "Get <speaker> on the shows you want", a "?" in the violet plate. Each act runs the page's own
 * handler, the same one the page's buttons use.
 */

interface PageWelcomeBaseProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  model: WelcomeModel;
  /** Which design to draw. Defaults to the classic one. */
  variant?: WelcomeVariant;
  /** Every act and the dismissal, for analytics. */
  onAction?: (action: WelcomeActionId) => void;
}

export interface PodcastWelcomeModalProps extends PageWelcomeBaseProps {
  podcastName: string;
  podcastImageUrl: string | null;
  handlers: { nominate: () => void; board: () => void; ask: () => void; share: () => void };
}

export function PodcastWelcomeModal({ podcastName, podcastImageUrl, handlers, ...rest }: PodcastWelcomeModalProps) {
  return (
    <WelcomeModal
      {...rest}
      page="podcast"
      title={
        <>
          Get <span className="text-[#ffcc5f]">the guests you want</span> on <span className="text-[#c4b8ff]">{podcastName}</span>
        </>
      }
      person={null}
      show={{ name: podcastName, imageUrl: podcastImageUrl }}
      inviter={null}
      handlers={handlers}
    />
  );
}

export interface SpeakerWelcomeModalProps extends PageWelcomeBaseProps {
  speakerName: string;
  speakerImageUrl: string | null;
  handlers: { vote: () => void; board: () => void; ask: () => void; share: () => void };
}

export function SpeakerWelcomeModal({ speakerName, speakerImageUrl, handlers, ...rest }: SpeakerWelcomeModalProps) {
  return (
    <WelcomeModal
      {...rest}
      page="speaker"
      title={
        <>
          Get <span className="text-[#ffcc5f]">{speakerName}</span> on <span className="text-[#c4b8ff]">the shows you want</span>
        </>
      }
      person={{ name: speakerName, imageUrl: speakerImageUrl }}
      show={null}
      inviter={null}
      handlers={handlers}
    />
  );
}
