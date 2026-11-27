import type { Meta, StoryObj } from "@storybook/nextjs";
import { SocialFeedCard } from "./SocialFeedCard";

const meta: Meta<typeof SocialFeedCard> = {
  title: "Organisms/Cards/SocialFeedCard",
  component: SocialFeedCard,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A card component displaying social media icons connected to a feed list with curved lines.",
      },
    },
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="w-full max-w-2xl mx-auto p-8 bg-dld-black min-h-[600px]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: "See Fan Feedback in One Place",
    description:
      "Stop hunting across X, Discord, Reddit, etc. dLogos aggregates guest requests, questions and topic suggestions from everywhere your fans are talking",
    socialIcons: [
      { variant: "x", label: "X" },
      { variant: "tiktok", label: "TikTok" },
      { variant: "discord", label: "Discord" },
      { variant: "instagram", label: "Instagram" },
      { variant: "reddit", label: "Reddit" },
      { variant: "youtube", label: "YouTube" },
    ],
    feedItems: [
      {
        id: "1",
        text: "AI Tech Innovations",
        count: 1342,
        createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: "2",
        text: "Mental Health in Startups",
        count: 498,
        createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: "3",
        text: "Future of Remote Work",
        count: 185,
        createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
  },
};

