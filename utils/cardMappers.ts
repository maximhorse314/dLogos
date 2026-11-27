import type { SpeakerData } from "@/types/speaker";
import type { PodcasterData } from "@/types/podcaster";
import type { BaseSpeakerCardProps } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard.types";
import type { PodcasterCardProps } from "@/components/ui/organisms/cards/podcaster-card/PodcasterCard.types";

/**
 * Convert numeric size object to Tailwind arbitrary value string
 */
const convertSizeToTailwind = (size?: { width: number; height: number }): string | undefined => {
  if (!size) return undefined;
  // Convert to Tailwind arbitrary value format
  return `size-[${size.width}px]`;
};

/**
 * Transform legacy SpeakerData format to new BaseSpeakerCardProps format
 *
 * @param speaker - Legacy speaker data from mockSpeakers
 * @param imageSize - Optional size override for primary and secondary images (numeric format for backward compatibility)
 * @param voteUrl - Optional vote URL. If `onVote` is also provided, `onVote` wins.
 * @param onVote - Optional click handler. When set the action renders as a button
 *   (typically opening the engage modal) instead of a Link.
 * @returns Transformed speaker card props
 */
export const mapSpeakerDataToCardProps = (
  speaker: SpeakerData,
  imageSize?: { width: number; height: number },
  voteUrl?: string | null,
  onVote?: () => void,
): BaseSpeakerCardProps => ({
  title: speaker.speakerName,
  subtitle: speaker.speakerDescription,
  primaryImage: {
    src: speaker.speakerImageSrc,
    alt: speaker.speakerImageAlt || speaker.speakerName,
    size: convertSizeToTailwind(imageSize),
  },
  secondaryTitle: speaker.mediaTitle,
  secondaryImage: {
    src: speaker.mediaLogoSrc,
    alt: speaker.mediaTitle,
    size: convertSizeToTailwind(imageSize),
  },
  metric: {
    value: speaker.voteCount,
    label: "VOTES",
    icon: "check",
  },
  action: onVote
    ? {
        label: "VOTE NOW",
        onClick: onVote,
        variant: "primary",
      }
    : voteUrl
      ? {
          label: "VOTE NOW",
          url: voteUrl,
          variant: "primary",
        }
      : undefined,
});

/**
 * Transform legacy PodcasterData format to new PodcasterCardProps format
 * 
 * @param podcaster - Legacy podcaster data from mockPodcasters
 * @returns Transformed podcaster card props
 */
export const mapPodcasterDataToCardProps = (
  podcaster: PodcasterData
): Omit<PodcasterCardProps, "className"> => ({
  title: podcaster.title,
  image: {
    src: podcaster.imageUrl,
    alt: podcaster.imageAlt || podcaster.title,
  },
  metric: {
    value: podcaster.nomineesCount,
    label: "NOMINEES",
    icon: "star",
  },
  secondaryMetric: {
    value: podcaster?.votesCount || 0,
    label: "VOTES",
    showIcon: false,
  },
  displayMetric: true,
});

