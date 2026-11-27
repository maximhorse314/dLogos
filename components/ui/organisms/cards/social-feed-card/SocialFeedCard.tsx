import React from "react";
import { cn } from "@/utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { SocialFeedConnector } from "@/components/ui/molecules/social-feed-connector/SocialFeedConnector";
import { FeedList } from "@/components/ui/organisms/feed-list/FeedList";
import { SocialFeedCardProps } from "./SocialFeedCard.types";

export const SocialFeedCard: React.FC<SocialFeedCardProps> = ({
  title,
  description,
  socialIcons,
  feedItems,
  className,
}) => {
  return (
    <div className={cn("relative flex flex-col gap-8 bg-dld-darkGrey rounded-3xl md:p-12 p-6", className)}>
      {/* Header */}
      <div className="text-center">
        <Text variant="h5" className="text-dld-white">
          {title}
        </Text>
        <Text variant="bodyM" className="text-dld-white/80 mt-4">
          {description}
        </Text>
      </div>

      {/* Social Icons with Connector */}
      <div className="relative">
        <SocialFeedConnector socialIcons={socialIcons} />
        <FeedList
          items={feedItems}
          title="VERIFIED LISTENER TOPICS"
          className="backdrop-blur-sm bg-dld-white/10 px-4 py-8 rounded-3xl max-w-[380px] mx-auto"
          displayTimestamp={false}
        />
      </div>
    </div>
  );
};

export default SocialFeedCard;

