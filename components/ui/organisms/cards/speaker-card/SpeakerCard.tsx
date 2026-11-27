import * as React from "react";
import { SpeakerCardHero, SpeakerCardHeroProps } from "./variants/SpeakerCardHero";
import { SpeakerCardStandard, SpeakerCardStandardProps } from "./variants/SpeakerCardStandard";
import { SpeakerCardSimple, SpeakerCardSimpleProps } from "./variants/SpeakerCardSimple";
import { SpeakerCardTrending, SpeakerCardTrendingProps } from "./variants/SpeakerCardTrending";
import { SpeakerCardLive, SpeakerCardLiveProps } from "./variants/SpeakerCardLive";
import { SpeakerCardTopic, SpeakerCardTopicProps } from "./variants/SpeakerCardTopic";
import { SpeakerCardBasic, SpeakerCardBasicProps } from "./variants/SpeakerCardBasic";
import { SpeakerCardFan, SpeakerCardFanProps } from "./variants/SpeakerCardFan";
import { SpeakerCardProps, SpeakerCardFanProps as SpeakerCardFanPropsType } from "./SpeakerCard.types";

// Re-export the type for convenience
export type { SpeakerCardProps } from "./SpeakerCard.types";

export const SpeakerCard: React.FC<SpeakerCardProps> = (props) => {
  const { variant = "hero", ...restProps } = props;

  if (variant === "standard") {
    return <SpeakerCardStandard {...(restProps as SpeakerCardStandardProps)} />;
  }

  if (variant === "simple") {
    return <SpeakerCardSimple {...(restProps as SpeakerCardSimpleProps)} />;
  }

  if (variant === "trending") {
    return <SpeakerCardTrending {...(restProps as SpeakerCardTrendingProps)} />;
  }

  if (variant === "live") {
    return <SpeakerCardLive {...(restProps as SpeakerCardLiveProps)} />;
  }

  if (variant === "topic") {
    return <SpeakerCardTopic {...(restProps as SpeakerCardTopicProps)} />;
  }

  if (variant === "basic") {
    return <SpeakerCardBasic {...(restProps as SpeakerCardBasicProps)} />;
  }

  if (variant === "fan") {
    return <SpeakerCardFan {...(restProps as SpeakerCardFanPropsType)} />;
  }

  return <SpeakerCardHero {...(restProps as SpeakerCardHeroProps)} />;
};

export default SpeakerCard;
