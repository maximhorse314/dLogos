import * as React from "react";
import Image from "next/image";
import { cn } from "utils/utils";
import { Button } from "@/components/ui/atoms/button/Button";
import Text from "@/components/ui/atoms/typography/Text";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { Link } from "@/components/ui/atoms/typography/Link";
import { Tag } from "@/components/ui/atoms/tag/Tag";

export interface NominationCardProps {
  /** Unique nomination ID */
  nominationId: string;
  /** Speaker name */
  speakerName: string;
  /** Speaker image URL */
  speakerImage: string;
  /** Speaker X handle */
  speakerHandle?: string;
  /** Podcast name */
  podcastName: string;
  /** Podcast image URL */
  podcastImage: string;
  /** Topics/categories for this nomination */
  topics?: string[];
  /** Number of votes */
  voteCount?: number;
  /** Pledge amount */
  pledgeAmount?: number;
  /** Number of comments */
  commentCount?: number;
  /** Status badge */
  status?: "new" | "trending" | "near-goal" | "confirmed";
  /** Vote action handler */
  onVote?: () => void;
  /** Pledge action handler */
  onPledge?: () => void;
  /** Share action handler */
  onShare?: () => void;
  /** Click handler for card */
  onClick?: () => void;
  /** Additional className */
  className?: string;
  /** Whether the user has already voted */
  hasVoted?: boolean;
}

const statusStyles = {
  new: "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 border-0",
  trending: "bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400 border-0",
  "near-goal": "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 border-0",
  confirmed: "bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 border-0",
};

const statusLabels = {
  new: "New",
  trending: "Trending",
  "near-goal": "Near Goal",
  confirmed: "Confirmed",
};

export const NominationCard: React.FC<NominationCardProps> = ({
  nominationId,
  speakerName,
  speakerImage,
  speakerHandle,
  podcastName,
  podcastImage,
  topics = [],
  voteCount = 0,
  pledgeAmount = 0,
  commentCount = 0,
  status,
  onVote,
  onPledge,
  onShare,
  onClick,
  className,
  hasVoted = false,
}) => {
  const formatCurrency = (amount: number): string => {
    if (amount >= 1000) {
      return `$${(amount / 1000).toFixed(1)}K`;
    }
    return `$${amount}`;
  };

  const formatCount = (count: number): string => {
    if (count >= 1000) {
      return `${(count / 1000).toFixed(1)}K`;
    }
    return count.toString();
  };

  return (
    <div
      className={cn(
        "relative bg-white dark:bg-[#0e0b16] rounded-xl border border-gray-200 dark:border-[#251d3a] hover:border-purple-300 dark:hover:border-purple-600 transition-all cursor-pointer overflow-hidden group",
        className
      )}
      onClick={onClick}
    >
      {/* Card Content */}
      <div className="p-5 flex flex-col h-full">
        {/* Speaker and Podcast Images */}
        <div className="flex items-center justify-between gap-3 mb-4">
          {/* Speaker Image with gold ring */}
          <div className="relative">
            <div className="w-20 h-20 rounded-full overflow-hidden relative after:absolute after:inset-0 after:bg-gradient-to-r after:from-dld-gold1 after:via-dld-gold2 after:to-dld-gold3 after:p-[2px] after:[mask:linear-gradient(rgb(var(--dld-white))_0_0)_content-box,linear-gradient(rgb(var(--dld-white))_0_0)] after:![mask-composite:exclude] after:rounded-full p-[3px]">
              <Image
                src={speakerImage}
                alt={speakerName}
                width={80}
                height={80}
                className="w-full h-full object-cover rounded-full"
                sizes="80px"
                onError={(e) => {
                  console.error("Failed to load speaker image:", speakerImage);
                  const target = e.target as HTMLImageElement;
                  target.src = "/images/fallback.png";
                }}
              />
            </div>
          </div>

          {/* Arrow */}
          <div className="flex items-center">
            <Icon
              variant="doubleRightArrow"
              className="w-5 h-5 text-gray-300 dark:text-[#3a3152]"
            />
          </div>

          {/* Podcast Image */}
          <div className="w-20 h-20 rounded-lg overflow-hidden">
            <Image
              src={podcastImage}
              alt={podcastName}
              width={80}
              height={80}
              className="w-full h-full object-cover"
              sizes="80px"
              onError={(e) => {
                console.error("Failed to load podcast image:", podcastImage);
                const target = e.target as HTMLImageElement;
                target.src = "/images/fallback.png";
              }}
            />
          </div>
        </div>

        {/* Speaker Name */}
        <div className="mb-2">
          <Text
            variant="h6"
            className="text-gray-900 dark:text-white font-semibold"
          >
            {speakerName}
            {speakerHandle && (
              <span className="text-gray-500 dark:text-[#7e7287] ml-1.5 font-normal text-sm">
                {speakerHandle}
              </span>
            )}
          </Text>
        </div>

        {/* Podcast Name */}
        <div className="mb-3">
          <Text variant="bodyS" className="text-gray-600 dark:text-[#a89dba] line-clamp-1">
            on {podcastName}
          </Text>
        </div>

        {/* Topics */}
        {topics.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-4">
            {topics.slice(0, 3).map((topic, index) => (
              <Tag
                key={index}
                label={topic}
                variant="secondary"
                size="sm"
                className="bg-gray-100 dark:bg-[#251d3a] text-gray-600 dark:text-[#a89dba] border-0"
              />
            ))}
            {topics.length > 3 && (
              <Tag
                label={`+${topics.length - 3}`}
                variant="secondary"
                size="sm"
                className="bg-gray-100 dark:bg-[#251d3a] text-gray-600 dark:text-[#a89dba] border-0"
              />
            )}
          </div>
        )}

        {/* Metrics */}
        <div className="flex items-center gap-4 mb-4 text-sm">
          {/* Votes */}
          <div className="flex items-center gap-1.5">
            <Icon variant="heart" className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
            <Text variant="bodyS" className="text-gray-600 dark:text-[#a89dba]">
              {formatCount(voteCount)} votes
            </Text>
          </div>

          {/* Pledged - COMMENTED OUT */}
          {/* <div className="flex items-center gap-1.5">
            <Icon variant="dollar" className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
            <Text variant="bodyS" className="text-gray-600 dark:text-[#a89dba]">
              {formatCurrency(pledgeAmount)} pledged
            </Text>
          </div> */}

          {/* Comments */}
          {commentCount > 0 && (
            <div className="flex items-center gap-1.5">
              <Icon variant="message" className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
              <Text variant="bodyS" className="text-gray-600 dark:text-[#a89dba]">
                {formatCount(commentCount)} comments
              </Text>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2 mt-auto">
          {hasVoted ? (
            <Button
              variant="primary"
              size="sm"
              className="flex-1"
              onClick={(e) => {
                e.stopPropagation();
                onShare?.();
              }}
            >
              <Icon variant="share" className="w-4 h-4 mr-1.5" />
              Share
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              className="flex-1"
              onClick={(e) => {
                e.stopPropagation();
                onVote?.();
              }}
            >
              <Icon variant="heart" className="w-4 h-4 mr-1.5" />
              Vote
            </Button>
          )}
          {/* Pledge Button - COMMENTED OUT */}
          {/* <Button
            variant="secondary"
            size="sm"
            className={cn(
              "flex-1 bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] hover:bg-gray-200 dark:hover:bg-[#3a3152]"
            )}
            onClick={(e) => {
              e.stopPropagation();
              onVote?.();
            }}
          >
            <Icon variant="heart" className="w-4 h-4 mr-1.5" />
            Pledge
          </Button> */}
        </div>
      </div>
    </div>
  );
};

export default NominationCard;

