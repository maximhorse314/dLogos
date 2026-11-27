import * as React from "react";
import { MediaGridBase, BaseGridProps } from "@/components/common/MediaGridBase";
import { useAuthState } from "@/hooks/useAuthState";
import type { PodcastMoment } from "@/interfaces/podcast";
import { isPodcastMoment } from "@/utils/utils";

export interface MomentsGridProps extends BaseGridProps<PodcastMoment> {
  podcastSlug?: string;
  moments?: PodcastMoment[];
  unapprovedMoments?: PodcastMoment[];
}

export const MomentsGrid: React.FC<MomentsGridProps> = (props) => {
  const {
    moments = [],
    unapprovedMoments = [],
    podcastSlug,
    onReorder,
    ...baseProps
  } = props;
  const { userInfo } = useAuthState();
  const currentUserId = userInfo?.id ?? null;

  // Adapter to ensure only MediaItem[] is sent to onReorder
  const handleReorder =
    onReorder ?
      (items: any[]) => {
        onReorder(items.filter(isPodcastMoment));
      }
    : undefined;

  return (
    <MediaGridBase
      items={moments}
      unapprovedItems={unapprovedMoments}
      contextSlug={podcastSlug}
      currentUserId={currentUserId}
      onReorder={handleReorder}
      {...baseProps}
    />
  );
};
