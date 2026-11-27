import React from "react";
import { cn } from "@/utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { FeedItemCard } from "@/components/ui/molecules/cards/feed-item-card/FeedItemCard";
import { FeedListProps } from "./FeedList.types";
import { formatRelativeTime } from "@/utils/utils";

export const FeedList: React.FC<FeedListProps> = ({
  items,
  title,
  className,
  listClassName,
  displayTimestamp = true,
}) => {
  return (
    <div className={cn("flex flex-col gap-6", className)}>
      {/* Header */}
      {title && (
        <Text variant="linkS" className="text-dld-white/60">
          {title}
        </Text>
      )}

      {/* Feed Items List */}
      <div className={cn("flex flex-col gap-2", listClassName)}>
        {items.map((item) => (
          <FeedItemCard
            key={item.id}
            text={item.text}
            count={item.count}
            label={item.label}
            timeAgo={formatRelativeTime(item.createdAt)}
            displayTimestamp={displayTimestamp}
          />
        ))}
      </div>
    </div>
  );
};

export default FeedList;

