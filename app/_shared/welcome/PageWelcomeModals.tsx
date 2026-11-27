"use client";

import React from "react";
import type { WelcomeModel, WelcomeVariant } from "@/lib/welcome/welcomeLogic";
import type { WelcomeActionId } from "@/lib/welcome/welcomeAnalytics";
import { WelcomeModal } from "./WelcomeModal";

/**
 * THE PODCAST AND SPEAKER PAGES' WELCOME (Brian, 2026-09-28): the welcome shell
 * (WelcomeModal.tsx) with each page's content, from pageWelcomeLogic.ts.
 *
 * A podcast page names the show and leaves the guest as the fan's pick: "Get the guests you want
 * on <show>", a "?" in the gold ring. A speaker page names the person and leaves the show:
 * "Get <speaker> on the shows you want", a "?" in the violet plate. Each act runs the page's own
 * handler, the same one the page's buttons use; nominating and voting are links into the flow.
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
  handlers: { board: () => void; ask: () => void; share: () => void };
  /** "Nominate a guest": the page's own link into the flow. */
  nominateHref: string;
}

export function PodcastWelcomeModal({ podcastName, podcastImageUrl, handlers, nominateHref, ...rest }: PodcastWelcomeModalProps) {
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
      hrefs={{ nominate: nominateHref }}
    />
  );
}

export interface SpeakerWelcomeModalProps extends PageWelcomeBaseProps {
  speakerName: string;
  speakerImageUrl: string | null;
  handlers: { board: () => void; ask: () => void; share: () => void };
  /** "Vote": the page's own link into the flow. */
  voteHref: string;
}

export function SpeakerWelcomeModal({ speakerName, speakerImageUrl, handlers, voteHref, ...rest }: SpeakerWelcomeModalProps) {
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
      hrefs={{ vote: voteHref }}
    />
  );
}
