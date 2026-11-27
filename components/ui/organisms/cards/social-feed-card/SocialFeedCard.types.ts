import { SocialIcon } from "@/components/ui/molecules/social-icon-group/SocialIconGroup.types";
import { FeedItem } from "@/components/ui/organisms/feed-list/FeedList.types";

export interface SocialFeedCardProps {
  title: string;
  description: string;
  socialIcons: SocialIcon[];
  feedItems: FeedItem[];
  className?: string;
}

