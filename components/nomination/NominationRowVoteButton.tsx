"use client";

import React from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { useAuthState } from "@/hooks/useAuthState";
import { useQuickVote } from "@/hooks/useQuickVote";
import {
  speakerIdentifier,
  type SignatureTarget,
} from "@/lib/nomination/postNominationSignature";
import { cn } from "@/utils/utils";

export type NominationRowVoteState = "vote" | "shape" | "rally" | "voted";

/** Key for the "this row's vote just committed" latch. Both axes are in it
 *  because a board varies one or the other: the podcast page's leaderboard
 *  varies the nominee, the speaker page's board varies the podcast. */
export function nominationVoteKey(podcastId: string, nomineeIdentifier: string) {
  return `${podcastId}:${nomineeIdentifier}`;
}

/** Same key, derived from the target the engage flow hands back on commit. */
export function votedKey(target: SignatureTarget): string | null {
  const identifier = speakerIdentifier(target.speaker);
  return identifier ? nominationVoteKey(target.podcast.id, identifier) : null;
}

interface NominationRowVoteButtonProps {
  podcastId: string;
  /** Slug-first nominee identifier, bare handle as the fallback. Both resolve
   *  on the signatures routes; only the slug exists for an X-less nominee. */
  nomineeIdentifier: string;
  /** Cast the vote. The parent owns the engage modal (see the note above about
   *  portal events) and calls `trigger()` with this row's target. */
  onVote: () => void;
  /** Signed-out clicks land here instead of casting or deferring anything. */
  onRequireAuth: () => void;
  /** Set by the parent the moment this row's deferred vote commits, so the
   *  button settles without waiting on the signatures read to revalidate. */
  justVoted?: boolean;
  /** Post-vote step: shape topics for this pairing. Omit and a voted row
   *  settles on "Voted" rather than offering a step the page can't run. */
  onShape?: () => void;
  /** Post-vote step: rally (share). Same omission rule as `onShape`. */
  onRally?: () => void;
  /** Whether this voter has already shaped topics here — picks shape vs rally.
   *  Only consulted when `onShape` is given. */
  hasEngagedWithTopics?: boolean;
  className?: string;
}

/** Vote is the one primary on a row; the post-vote steps are secondaries
 *  (the home page's soft fill, never the retired gold/black); Voted is the
 *  ghost done-state, a hairline with a gold check, so a finished row sits
 *  below a live one instead of glowing brighter than it. */
const STATE_CONFIG: Record<
  NominationRowVoteState,
  { label: string; variant: "primary" | "secondary" | "ghost" }
> = {
  vote: { label: "Vote", variant: "primary" },
  shape: { label: "Shape", variant: "secondary" },
  rally: { label: "Rally", variant: "secondary" },
  voted: { label: "Voted", variant: "ghost" },
};

/**
 * The one Vote button for a nomination row, shared by the podcast page's Guest
 * Leaderboard and the speaker page's "where fans want them next" board so the
 * two can't drift into different vote affordances.
 *
 * Reading a vote and casting one are separate concerns: `useQuickVote` is
 * read-only here (a returning voter sees the settled state immediately), while
 * casting goes through the engage quick-vote flow the parent owns — which POSTs
 * via `postNominationSignature`, the chokepoint that carries analytics, the Meta
 * Pixel event, the favorites-stale broadcast and share-image regeneration.
 *
 * The parent owns the modal on purpose. React portal events bubble through the
 * REACT tree, not the DOM tree, so a modal rendered inside a click-navigable row
 * (`<tr onClick>` on desktop, a whole-card `<Link>` on mobile) would navigate the
 * page on every click inside the modal.
 */
export function NominationRowVoteButton({
  podcastId,
  nomineeIdentifier,
  onVote,
  onRequireAuth,
  justVoted = false,
  onShape,
  onRally,
  hasEngagedWithTopics,
  className,
}: NominationRowVoteButtonProps) {
  const { userSignedIn } = useAuthState();

  // Read-only: never call this hook's write methods (see docs/tech-debt.md,
  // "Voting hooks — two parallel write paths").
  const { hasVoted, isLoading } = useQuickVote({
    podcastId,
    xHandle: nomineeIdentifier,
  });

  const voted = hasVoted || justVoted;

  const state: NominationRowVoteState = !voted
    ? "vote"
    : onShape && !hasEngagedWithTopics
      ? "shape"
      : onRally
        ? "rally"
        : "voted";

  const config = STATE_CONFIG[state];

  const handleClick = (event: React.MouseEvent) => {
    // Rows navigate on click. Without both of these, voting also leaves the page.
    event.preventDefault();
    event.stopPropagation();

    if (!userSignedIn) {
      onRequireAuth();
      return;
    }

    if (state === "vote") onVote();
    else if (state === "shape") onShape?.();
    else if (state === "rally") onRally?.();
  };

  return (
    <Button
      size="sm"
      variant={config.variant}
      className={cn(
        "h-8 w-24 px-3 text-sm",
        // Voted is inert, not broken: keep the disabled semantics but not the
        // dimming — the hairline + check already say "done".
        state === "voted" && "disabled:opacity-100",
        className,
      )}
      onClick={handleClick}
      disabled={isLoading || state === "voted"}
    >
      {isLoading ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : state === "voted" ? (
        <>
          <Check className="h-3.5 w-3.5 text-dld-goldInk" />
          {config.label}
        </>
      ) : (
        config.label
      )}
    </Button>
  );
}
