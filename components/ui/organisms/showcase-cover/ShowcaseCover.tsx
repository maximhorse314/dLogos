import React from "react";
import Image from "next/image";
import { cn } from "@/utils/utils";
import CommentList from "@/components/ui/molecules/comment-list/CommentList";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import Text from "@/components/ui/atoms/typography/Text";
import { ProgressBar } from "@/components/ui/atoms/progressbar";
import { AvatarGroup } from "@/components/ui/molecules/avatar-group/AvatarGroup";
import { Button } from "@/components/ui/atoms/button/Button";
import { Link } from "@/components/ui/atoms/typography/Link";
import type { CardImage, CardAction, CardMetric } from "@/types/ui/card";
import type { Comment } from "@/types/ui/comment";

export interface ShowcaseCoverProps {
  /** Container styling */
  containerClassName?: string;

  /** Top section with icon, label and avatars */
  topSection?: {
    icon: string;
    label: string;
    avatars: Array<{
      src: string;
      alt: string;
      name?: string;
    }>;
  };

  /** Center image */
  image: CardImage & {
    width?: number;
    height?: number;
  };

  /** Comments section */
  comments?: {
    items: Comment[];
    displayCount?: number;
    fadedCount?: number;
    totalLabel?: string; // e.g., "comments", "reviews"
    totalCount?: number;
  };

  /** Metrics section with progress bar */
  metric?: CardMetric & {
    showProgress?: boolean;
    progressValue?: number;
    progressMax?: number;
    progressVariant?: "default" | "gold" | "purple";
    progressTrackColor?: string;
  };

  /** Bottom action section */
  action?: CardAction & {
    avatars?: Array<{
      src: string;
      alt: string;
      name?: string;
    }>;
    avatarVariant?: "circle" | "rounded" | "hexagon";
    avatarSize?: "xs" | "sm" | "md" | "lg" | "xl";
    secondaryLabel?: string; // e.g., "+42 comments"
  };
}

export const ShowcaseCover: React.FC<ShowcaseCoverProps> = ({
  containerClassName,
  topSection,
  image,
  comments,
  metric,
  action,
}) => {
  console.log(action);
  return (
    <div
      className={cn(
        "flex lg:flex-row flex-col justify-between items-start gap-[73px] bg-dld-darkGrey px-6 py-10 rounded-2xl",
        containerClassName
      )}
    >
      {/* Left Section - Top nominees/participants */}
      {topSection && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Icon variant={topSection.icon as any} className="w-5 h-5 text-dld-white" />
            <Text variant="linkS" className="text-dld-white uppercase">
              {topSection.label}
            </Text>
          </div>
          <AvatarGroup
            avatars={topSection.avatars}
            variant="circle"
            size="lg"
            max={topSection.avatars.length}
            spacing="tight"
          />
        </div>
      )}

      {/* Center Section - Image */}
      <div className="lg:w-[288px] lg:h-[220px] w-full relative">
        <Image
          src={image.src}
          alt={image.alt}
          width={image.width || 288}
          height={image.height || 288}
          className="w-full h-full object-cover rounded-lg"
        />
      </div>

      {/* Right Section - Comments, Metrics, Actions */}
      <div className="space-y-12 w-full lg:w-auto">
        {/* Comments List */}
        {comments && comments.items && comments.items.length > 0 && (
          <CommentList
            comments={comments.items.slice(0, comments.displayCount || 2)}
            fadedCommentsCount={comments.fadedCount || 1}
          />
        )}

        {/* Metrics with Progress Bar */}
        {metric && (
          <div className="flex gap-4 items-center">
            <div>
              <Text as="span" variant="h4" className="text-dld-white font-normal">
                {metric.formatter
                  ? metric.formatter(metric.value)
                  : metric.value.toLocaleString()}
              </Text>
              <Text as="span" variant="caption" className="font-normal text-dld-white block">
                {metric.label}
              </Text>
            </div>
            {metric.showProgress && (
              <ProgressBar
                value={metric.progressValue || 0}
                max={metric.progressMax}
                variant={metric.progressVariant || "default"}
                height="sm"
                trackColor={metric.progressTrackColor || "bg-gray-700"}
              />
            )}
          </div>
        )}

        {/* Action Section - Avatars + Button */}
        {action && (
          <div className="flex lg:flex-row flex-col lg:items-center lg:justify-between items-start justify-between gap-8 lg:gap-4">
            <div className="flex items-center gap-2">
              {action.avatars && action.avatars.length > 0 && (
                <AvatarGroup
                  avatars={action.avatars}
                  variant={action.avatarVariant || "hexagon"}
                  size={action.avatarSize || "md"}
                  max={action.avatars.length}
                  spacing="normal"
                />
              )}
              {action.secondaryLabel && (
                <Text as="span" variant="bodyS" className="text-dld-white/70 uppercase">
                  {action.secondaryLabel}
                </Text>
              )}
            </div>
            {action && action.url && (
              <Button
                asChild
                variant={action.variant || "primary"}
                size="sm"
                className="uppercase w-full lg:w-auto"
              >
                <Link href={action.url}>
                  {action.label}
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ShowcaseCover;

