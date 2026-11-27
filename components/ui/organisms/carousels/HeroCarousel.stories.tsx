import type { Meta, StoryObj } from "@storybook/nextjs";
import { HeroCarousel } from "./HeroCarousel";

const meta: Meta<typeof HeroCarousel> = {
  title: "Organisms/Carousels/HeroCarousel",
  component: HeroCarousel,
  parameters: {
    layout: "padded",
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof HeroCarousel>;

export const Default: Story = {
  args: {
    slides: [
      {
        type: "speaker",
        data: {
          speakerName: "John Doe",
          speakerImageSrc: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=200",
          speakerImageAlt: "John Doe",
          mediaTitle: "Tech Talk",
          mediaLogoSrc: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=200",
          voteCount: 0,
          onVoteClick: () => {},
        },
      },
      {
        type: "topic",
        data: {
          title: "Sam Altman",
          primaryImage: {
            src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200",
            alt: "Sam Altman",
          },
          secondaryTitle: "Lex Fridman Podcast",
          secondaryImage: {
            src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=200",
            alt: "Lex Fridman Podcast",
          },
          badge: { label: "AI Ethics", icon: "trending" },
          caption: "Should AI be regulated like medicine or nuclear power?",
          variant: "topic",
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
              icon: "users",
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
    ],
    autoPlayInterval: 3000,
    showDots: true,
  },
};

