import { HeroSlide } from "@/components/ui/organisms/carousels/HeroCarousel.types";
import { standardSpeakers } from "./mockCarouselSpeakers";

/**
 * Mock data for Hero Carousel with three slides:
 * 1. Speaker card (standard variant) - uses existing standardSpeakers data
 * 2. Question card (SpeakerCardLive with caption)
 * 3. Stats grid
 */
export const heroCarouselSlides: HeroSlide[] = [
  {
    type: "speaker",
    data: standardSpeakers[6], // Use first speaker from standardSpeakers
  },
  {
    type: "topic",
    data: {
      title: standardSpeakers[6].speakerName,
      primaryImage: {
        src: standardSpeakers[6].speakerImageSrc,
        alt: standardSpeakers[6].speakerImageAlt || standardSpeakers[6].speakerName,
      },
      secondaryTitle: standardSpeakers[6].mediaTitle,
      secondaryImage: {
        src: standardSpeakers[6].mediaLogoSrc,
        alt: standardSpeakers[6].mediaTitle,
      },
      caption: "Should AI be regulated like medicine or nuclear power?",
      variant: "topic",
      badge: { label: "AI Ethics", icon: "trending" },
      metrics: {
        favorites: 1443,
        comments: 1443,
        votes: 604,
      },
    },
  },
  {
    type: "stats",
    data: {
      stats: [
        {
          icon: "usersVote",
          value: 28543,
          label: "Active Voters",
        },
        {
          icon: "comment",
          value: 156,
          label: "New Suggestions",
        },
      ],
    },
  },
];

