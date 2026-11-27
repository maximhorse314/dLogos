"use client";

import { GoldRingAvatar, PodcastGradientBorder } from "@/components/v3/V3Primitives";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { useAuthState } from "@/hooks/useAuthState";
import { ConfettiOverlay } from "./ConfettiOverlay";
import { ShareButtons } from "./ShareButtons";
import { getShareUrl, generateShareMessage } from "./shareMessageUtils";
import { getAvatarImageUrl, getHighResTwitterAvatar } from "@/utils/utils";
import type { Podcast } from "@/interfaces/podcast";
import type { VoteResult } from "./types";

import Image from "next/image";
interface StepVoteShareProps {
  podcast: Podcast;
  voteResult: VoteResult;
  onContinue: () => void;
  /** Sharer's invite code, embedded as ?ref= so referred votes attribute back. */
  inviteCode?: string;
}

export default function StepVoteShare({ podcast, voteResult, onContinue, inviteCode }: StepVoteShareProps) {
  const { userInfo } = useAuthState();
  const nominee = voteResult.nominee;
  const displayName = nominee.first_name || nominee.x_handle?.replace(/^@/, "") || "this guest";
  const avatarUrl = nominee.image_url
    ? getHighResTwitterAvatar(nominee.image_url)
    : undefined;

  const voterNumber = Math.max(voteResult.votesCount ?? 1, 1);
  const voterName = userInfo?.first_name || userInfo?.username || userInfo?.x_handle?.replace(/^@/, "") || "You";
  const voterInitial = voterName.charAt(0).toUpperCase() || "Y";
  const voterImageUrl = getAvatarImageUrl(userInfo?.image_url) || undefined;

  const shareUrl = getShareUrl(podcast, nominee.slug || nominee.x_handle, undefined, inviteCode);
  const shareText = generateShareMessage({
    tone: "casual",
    podcast,
    voteResult,
    shapeResult: null,
    includeVoterCount: true,
    includeTopic: false,
    includeQuestion: false,
  });

  return (
    <ConfettiOverlay>
      {/* Avatar Row */}
      <div className="flex items-center justify-center gap-4 py-4 px-5 bg-gray-50 dark:bg-dld-white/[0.03]">
        <GoldRingAvatar
          size="lg"
          name={displayName}
          imageUrl={avatarUrl}
        />

        <BlinkerArrow size="sm" />

        <PodcastGradientBorder>
          <Image
            src={podcast.image_url || ""}
            alt={podcast.name}
            width={48}
            height={48}
            sizes="48px"
            className="w-12 h-12 rounded-lg object-cover"
          />
        </PodcastGradientBorder>
      </div>

      {/* Voter hexagon */}
      <div className="flex flex-col items-center px-5 pt-5">
        <HexagonVoterAvatar
          src={voterImageUrl}
          alt={voterName}
          initials={voterInitial}
          size="md"
        />
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          You&apos;re voter #{voterNumber}
        </p>
      </div>

      {/* Share prompt */}
      <div className="text-center px-5 py-6">
        <p className="font-author font-bold text-xl text-gray-900 dark:text-white mb-4">
          Share your vote to rally more support
        </p>

        {/* Share Buttons */}
        <div className="flex justify-center">
          <ShareButtons
            shareUrl={shareUrl}
            shareText={shareText}
            surface="universal_vote_share"
            target={{
              kind: "guest",
              podcastId: podcast.id ?? "unknown",
              nomineeSlug: nominee.slug ?? undefined,
              nomineeXHandle: nominee.x_handle ?? "@unknown",
              podcastName: podcast.name ?? undefined,
              podcastSlug: podcast.slug ?? undefined,
              nomineeProfileId: nominee.id ?? undefined,
              nomineeName: displayName,
              voteCount: voteResult.votesCount ?? undefined,
              inviteCode,
            }}
          />
        </div>

        {/* CTA */}
        <button
          className="w-full bg-dld-violet text-white font-author font-medium rounded-lg px-4 py-2.5 text-sm active:scale-95 transition-all duration-200 mt-4"
          onClick={onContinue}
        >
          {/* P5: the fork is gone with the pledge step. "Put skin in the game" pointed at a
              step that no longer exists in this flow, and the continue always goes to shape. */}
          Shape the conversation
        </button>
      </div>
    </ConfettiOverlay>
  );
}
