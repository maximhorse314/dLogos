import React from "react";
import { FanCard, FanCardProps } from "@/components/ui/organisms/cards/fan-card";

export interface ShareBannerContentProps {
  userProfile: Omit<FanCardProps, "className">;
}

export const ShareBannerContent: React.FC<ShareBannerContentProps> = ({
  userProfile
}) => {
  return <FanCard {...userProfile} />;
};

export default ShareBannerContent;

