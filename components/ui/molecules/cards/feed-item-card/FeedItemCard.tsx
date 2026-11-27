import React, { useState, useEffect } from "react";
import { cn } from "@/utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { Badge } from "@/components/ui/badge";
import { FeedItemCardProps } from "./FeedItemCard.types";

export const FeedItemCard: React.FC<FeedItemCardProps> = ({
  text,
  count,
  label = "UPVOTES",
  timeAgo,
  className,
  displayTimestamp = true,
}) => {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  return (
    <div
      className={cn(
        "rounded-lg p-4 flex justify-between items-center gap-4",
        "backdrop-blur-md border border-dld-white/10",
        className
      )}
    >
      {/* Main Content */}
      <div>
        <Text variant="h6" className="text-dld-white/60">
          {text}
        </Text>
        {/* Time Ago */}
        {displayTimestamp && (
          <Text variant="captionS" className="text-dld-white/60 uppercase mt-2" suppressHydrationWarning>
            {isMounted ? timeAgo : ""}
          </Text>
        )}
      </div>
      <Text
        variant="captionS"
        className="bg-gradient-to-r from-dld-gold2 to-dld-gold3 bg-clip-text text-transparent uppercase whitespace-nowrap"
      >
        {count.toLocaleString()} {label}
      </Text>
    </div>
  );
};

export default FeedItemCard;

