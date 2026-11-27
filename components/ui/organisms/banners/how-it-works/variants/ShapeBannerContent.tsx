import React from "react";
import Text from "@/components/ui/atoms/typography/Text";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { AvatarGroup } from "@/components/ui/molecules/avatar-group/AvatarGroup";

export interface ShapeBannerContentProps {
  featuredQuestion: {
    question: string;
    askedBy: string;
    views: string;
    comments: string;
    shares: string;
    communityResponses: number;
    communityAvatars: string[];
  };
}

export const ShapeBannerContent: React.FC<ShapeBannerContentProps> = ({
  featuredQuestion
}) => {
  return (
    <div className="lg:w-[440px] lg:h-[295px] h-auto w-full flex-shrink-0 relative rounded-2xl border border-dld-white/50 backdrop-blur-sm bg-dld-white/10 p-4 flex flex-col justify-between">
      <div className="flex gap-2 lg:absolute top-4 right-4 self-end">
        <Icon variant="featured" />
        <Text variant="bodyM" className="text-dld-amber uppercase">FEATURED ON SHOW</Text>
      </div>
      <div className="flex-1 flex flex-col justify-center">
        <Text variant="bodyL" className="text-dld-white my-[35px]">&ldquo;{featuredQuestion.question}&rdquo;</Text>
        <Text variant="bodyM" className="text-dld-white/80 mb-4">Your question asked by {featuredQuestion.askedBy}</Text>
        <div className="flex gap-4 mb-4">
          <div className="flex items-center gap-1">
            <Icon variant="view" className="w-4 h-4 text-dld-white" />
            <Text as="span" variant="bodyS" className="text-dld-white">{featuredQuestion.views}</Text>
          </div>
          <div className="flex items-center gap-1">
            <Icon variant="comment" className="w-4 h-4 text-dld-white" />
            <Text as="span" variant="bodyS" className="text-dld-white">{featuredQuestion.comments}</Text>
          </div>
          <div className="flex items-center gap-1">
            <Icon variant="share" className="w-4 h-4 text-dld-white" />
            <Text as="span" variant="bodyS" className="text-dld-white">{featuredQuestion.shares}</Text>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <AvatarGroup
            avatars={featuredQuestion.communityAvatars.map((avatar, index) => ({
              src: avatar,
              alt: `Community member ${index + 1}`,
              name: `Community member ${index + 1}`
            }))}
            max={6}
            size="xs"
            variant="hexagon"
            spacing="tight"
            showCount={false}
          />
          <div className="gap-1">
            <Text variant="bodyS" className="text-dld-white">+{featuredQuestion.communityResponses}</Text>
            <Text variant="bodyS" className="text-dld-white/80">Community Responses</Text>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ShapeBannerContent;

