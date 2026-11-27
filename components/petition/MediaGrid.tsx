import * as React from "react";
import { MediaGridBase, BaseGridProps } from "@/components/common/MediaGridBase";
import { useAuthState } from "@/hooks/useAuthState";
import { MediaItem } from "@/interfaces/petition";
import { isMediaItem } from "@/utils/utils";

export interface MediaGridProps extends BaseGridProps<MediaItem> {
  petitionSlug?: string;
  media?: MediaItem[];
  unapprovedMedia?: MediaItem[];
}

export const MediaGrid: React.FC<MediaGridProps> = (props) => {
  const {
    media = [],
    unapprovedMedia = [],
    petitionSlug,
    onReorder,
    ...baseProps
  } = props;
  const { userInfo } = useAuthState();
  const currentUserId = userInfo?.id ?? null;

  // Adapter to ensure only MediaItem[] is sent to onReorder
  const handleReorder =
    onReorder ?
      (items: any[]) => {
        onReorder(items.filter(isMediaItem));
      }
    : undefined;

  return (
    <MediaGridBase
      items={media}
      unapprovedItems={unapprovedMedia}
      contextSlug={petitionSlug}
      currentUserId={currentUserId}
      onReorder={handleReorder}
      {...baseProps}
    />
  );
};
