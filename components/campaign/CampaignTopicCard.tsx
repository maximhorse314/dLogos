import React, { useState } from "react";
import Link from "next/link";
import { Share2, Loader2 } from "lucide-react";
import Text from "@/components/ui/atoms/typography/Text";
import { Button } from "@/components/ui/atoms/button/Button";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { getInitials } from "@/utils/utils";
import type { SpeakerCampaign, PodcastCampaign } from "@/interfaces/campaign";

type CampaignTopic = SpeakerCampaign | PodcastCampaign;

interface CampaignTopicCardProps {
  campaign: CampaignTopic;
  onVote?: (campaignSlug: string, speakerId: string, hasVoted: boolean) => Promise<{ success: boolean; voted: boolean; voteCount: number }>;
  onShare?: (campaign: CampaignTopic) => void;
}

export const CampaignTopicCard: React.FC<CampaignTopicCardProps> = ({
  campaign,
  onVote,
  onShare,
}) => {
  const [isVoting, setIsVoting] = useState(false);
  const [localHasVoted, setLocalHasVoted] = useState(campaign.has_voted);
  const [localVoteCount, setLocalVoteCount] = useState(campaign.vote_count);

  // Sync with props when they change
  React.useEffect(() => {
    setLocalHasVoted(campaign.has_voted);
    setLocalVoteCount(campaign.vote_count);
  }, [campaign.has_voted, campaign.vote_count]);

  const handleVoteClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!onVote || isVoting) return;

    setIsVoting(true);

    // Optimistic update
    const newVoted = !localHasVoted;
    setLocalHasVoted(newVoted);
    setLocalVoteCount((prev) => prev + (newVoted ? 1 : -1));

    try {
      const result = await onVote(campaign.campaign_slug, campaign.id, campaign.has_voted ?? false);
      if (result.success) {
        setLocalHasVoted(result.voted);
        setLocalVoteCount(result.voteCount);
      } else {
        // Revert on failure
        setLocalHasVoted(campaign.has_voted);
        setLocalVoteCount(campaign.vote_count);
      }
    } catch {
      // Revert on error
      setLocalHasVoted(campaign.has_voted);
      setLocalVoteCount(campaign.vote_count);
    } finally {
      setIsVoting(false);
    }
  };

  const handleShareClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onShare?.(campaign);
  };

  const voters = campaign.voters || [];

  return (
    <Link
      href={`/petitions/${campaign.campaign_slug}`}
      className="block p-4 rounded-lg bg-gray-800/50 hover:bg-gray-800 transition-colors"
    >
      {/* Title Row */}
      <div className="mb-2">
        <Text variant="bodyM" className="font-semibold text-white leading-tight">
          {campaign.campaign_title}
        </Text>
      </div>

      {/* Description */}
      {campaign.campaign_hook && (
        <Text variant="caption" className="text-gray-400 line-clamp-2 mb-4">
          {campaign.campaign_hook}
        </Text>
      )}

      {/* Voters and Actions Row */}
      <div className="flex items-center justify-between gap-4 mt-3">
        {/* Hexagon Voter Avatars with +N count */}
        <div className="flex items-center">
          <div className="flex items-center -space-x-2">
            {voters.slice(0, 5).map((voter, index) => (
              <HexagonVoterAvatar
                key={voter.id}
                src={voter.image_url}
                alt={voter.name}
                initials={getInitials(voter.name)}
                size="sm"
                className={index > 0 ? "-ml-2" : ""}
              />
            ))}
          </div>
          {/* Show +N for remaining votes */}
          {localVoteCount > voters.length && voters.length > 0 && (
            <span className="ml-2 text-sm text-gray-400 font-medium">
              +{localVoteCount - voters.length}
            </span>
          )}
          {voters.length === 0 && localVoteCount === 0 && (
            <span className="text-xs text-gray-500">Be the first to vote!</span>
          )}
          {voters.length === 0 && localVoteCount > 0 && (
            <span className="text-sm text-gray-400 font-medium">
              {localVoteCount} {localVoteCount === 1 ? "vote" : "votes"}
            </span>
          )}
        </div>

        {/* Vote and Share Buttons */}
        <div className="flex items-center gap-2">
          {onVote && (
            <Button
              size="sm"
              variant="primary"
              onClick={handleVoteClick}
              disabled={isVoting}
              className={
                localHasVoted
                  ? "!bg-dld-violet/50 hover:!bg-dld-violet/60 !text-white/80"
                  : ""
              }
            >
              {isVoting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : localHasVoted ? (
                "Voted"
              ) : (
                "Vote"
              )}
            </Button>
          )}
          <button
            onClick={handleShareClick}
            className="p-2 border border-gray-600 rounded-lg hover:bg-gray-700 transition-colors"
            aria-label="Share"
          >
            <Share2 className="w-4 h-4 text-gray-400" />
          </button>
        </div>
      </div>
    </Link>
  );
};
