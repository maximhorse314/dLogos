import type { Meta, StoryObj } from "@storybook/nextjs";
import { TrendingGuestCard } from "./TrendingGuestCard";
import { SpeakerCardLiveProps } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard.types";

const meta: Meta<typeof TrendingGuestCard> = {
  title: "Organisms/Cards/TrendingGuestCard",
  component: TrendingGuestCard,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A card component that wraps a trending speaker card with a title and description header.",
      },
    },
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="w-full max-w-2xl mx-auto p-8 bg-dld-black">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: "Drive Attention Before You Hit Record",
    description:
      "Fans drive buzz and hype around potential guests—reaching new listeners before the episode even exists",
    speakerCardProps: {
      variant: "live",
      title: "Pavel Durov",
      primaryImage: {
        src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200",
        alt: "Pavel Durov",
      },
      secondaryTitle: "Lex Fridman",
      secondaryImage: {
        src: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=200",
        alt: "Lex Fridman",
      },
      badge: { label: "TRENDING", icon: "trending" },
      metric: { value: 58371, label: "Votes" },
      speakerPodcastSideBySide: true,
      renderMetric: () => (
        <div className="flex flex-col gap-1">
          <span className="text-dld-white text-sm font-semibold">58,371</span>
          <span className="text-dld-white/60 text-xs uppercase">Votes</span>
          <span className="text-dld-white/80 text-xs">
            + 735 questions from fans
          </span>
        </div>
      ),
    } as SpeakerCardLiveProps,
  },
};

