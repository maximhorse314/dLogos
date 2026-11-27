"use client";

import React from "react";
import type { WelcomeModel, WelcomeVariant } from "@/lib/welcome/welcomeLogic";
import type { WelcomeActionId } from "@/lib/welcome/welcomeAnalytics";
import { WelcomeModal } from "./WelcomeModal";

/**
 * THE NOMINATION WELCOME MODAL (Brian, 2026-09-28): the welcome shell (WelcomeModal.tsx) with a
 * nomination's content. Both halves are named, "Get <guest> on <show>", and the acts are vote,
 * ask, say why, and share. The page resolves the optional inviter; the modal fetches nothing.
 */

export interface NominationWelcomeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  model: WelcomeModel;
  speakerName: string;
  podcastName: string;
  speakerImageUrl: string | null;
  podcastImageUrl: string | null;
  inviter: { name: string; avatarUrl: string | null } | null;
  /** Which design to draw. Defaults to the classic one. */
  variant?: WelcomeVariant;
  /** The vote, say-why and share acts' links into the nominate flow (the page's flow hrefs). */
  hrefs: { vote: string; voice: string; share: string };
  /** Asking scrolls the page to its questions. */
  onAsk: () => void;
  /** Every act and the dismissal, for analytics. */
  onAction?: (action: WelcomeActionId) => void;
}

export function NominationWelcomeModal({
  open,
  onOpenChange,
  model,
  speakerName,
  podcastName,
  speakerImageUrl,
  podcastImageUrl,
  inviter,
  variant,
  hrefs,
  onAsk,
  onAction,
}: NominationWelcomeModalProps) {
  return (
    <WelcomeModal
      page="nomination"
      open={open}
      onOpenChange={onOpenChange}
      model={model}
      variant={variant}
      title={
        <>
          Get <span className="text-[#ffcc5f]">{speakerName}</span> on <span className="text-[#c4b8ff]">{podcastName}</span>
        </>
      }
      person={{ name: speakerName, imageUrl: speakerImageUrl }}
      show={{ name: podcastName, imageUrl: podcastImageUrl }}
      inviter={inviter}
      handlers={{ ask: onAsk }}
      hrefs={hrefs}
      onAction={onAction}
    />
  );
}
