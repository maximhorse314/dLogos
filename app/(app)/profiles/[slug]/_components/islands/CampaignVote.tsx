"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import { Loader2, Share2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { getAnonymousId } from "@/utils/anonymousId";
import { cn } from "@/utils/utils";
import { loadCampaignVoteState, voteForCampaignSpeaker } from "../../_lib/actions";

/**
 * A campaign topic card's Vote / Voted toggle — `CampaignTopicCard` wired to
 * `useSpeakerCampaigns().voteSpeaker`, kept a client leaf because the voter is a
 * browser-held anonymous id (`utils/anonymousId`), which the server cannot see.
 * On mount it asks `loadCampaignVoteState` whether this browser already voted (the
 * original's own read); a click is `voteForCampaignSpeaker`, optimistic
 * (`useOptimistic`) then settled by the action's answer. It draws the card's whole
 * bottom row, so the count beside the voter avatars (server-rendered, passed in)
 * and the button always agree. The share button is inert, as on the Pages route
 * (the speaker page passes the card no share handler).
 */
export function CampaignVoteRow({
  profileKey,
  campaignSlug,
  speakerId,
  voteCount,
  voters,
  avatars,
}: {
  /** The speaker's handle, as the campaigns route is keyed. */
  profileKey: string;
  campaignSlug: string;
  speakerId: string;
  voteCount: number;
  /** How many voter avatars the card drew (the "+N" is the rest). */
  voters: number;
  avatars: React.ReactNode;
}) {
  const [settled, setSettled] = useState({ voted: false, count: voteCount });
  const [{ voted, count }, setOptimistic] = useOptimistic(settled);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let live = true;
    loadCampaignVoteState({ profileKey, anonymousId: getAnonymousId() })
      .then((result) => {
        const row = result.success ? result.data?.campaigns.find((c) => c.id === speakerId) : undefined;
        if (live && row) setSettled({ voted: !!row.has_voted, count: row.vote_count ?? voteCount });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [profileKey, speakerId, voteCount]);

  const toggle = (event: React.MouseEvent) => {
    // The card is a link; voting must not follow it.
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;
    const before = settled;
    startTransition(async () => {
      setOptimistic({ voted: !before.voted, count: before.count + (before.voted ? -1 : 1) });
      const result = await voteForCampaignSpeaker({ campaignSlug, speakerId, anonymousId: getAnonymousId(), vote: !before.voted }).catch(() => null);
      if (result?.success && result.data) {
        setSettled({ voted: result.data.voted, count: result.data.vote_count });
        return;
      }
      console.error("[profile] campaign vote failed", result?.error);
      const { toast } = await import("sonner");
      toast.error(result?.message ?? "Couldn't record your vote — please try again.");
    });
  };

  return (
    <div className="flex items-center justify-between gap-4 mt-3">
      <div className="flex items-center">
        <div className="flex items-center -space-x-2">{avatars}</div>
        {count > voters && voters > 0 && <span className="ml-2 text-sm text-gray-400 font-medium">+{count - voters}</span>}
        {voters === 0 && count === 0 && <span className="text-xs text-gray-500">Be the first to vote!</span>}
        {voters === 0 && count > 0 && (
          <span className="text-sm text-gray-400 font-medium">
            {count} {count === 1 ? "vote" : "votes"}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          disabled={pending}
          className={cn(buttonVariants({ variant: "primary", size: "sm" }), voted && "!bg-dld-violet/50 hover:!bg-dld-violet/60 !text-white/80")}
        >
          {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : voted ? "Voted" : "Vote"}
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          className="p-2 border border-gray-600 rounded-lg hover:bg-gray-700 transition-colors"
          aria-label="Share"
        >
          <Share2 className="w-4 h-4 text-gray-400" />
        </button>
      </div>
    </div>
  );
}
