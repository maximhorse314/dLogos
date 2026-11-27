import React from "react";
import { SpeakerCard } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard";

export interface VoteBannerContentProps {
  speakerName: string;
  podcastName: string;
  voteCount: number;
  speakerImage: string;
  podcastLogo: string;
  liveNominationsTitle?: string;
}

export const VoteBannerContent: React.FC<VoteBannerContentProps> = ({
  speakerName,
  podcastName,
  voteCount,
  speakerImage,
  podcastLogo,
  liveNominationsTitle = "LIVE NOMINATIONS"
}) => {
  return (
    <SpeakerCard
      variant="live"
      title={speakerName}
      primaryImage={{
        src: speakerImage,
        alt: speakerName,
      }}
      secondaryTitle={podcastName}
      secondaryImage={{
        src: podcastLogo,
        alt: podcastName,
      }}
      metric={{
        value: voteCount,
        label: "VOTES",
        icon: "check",
      }}
      badge={{
        label: liveNominationsTitle,
        icon: "live",
      }}
      className="self-center"
    />
  );
};

export default VoteBannerContent;

