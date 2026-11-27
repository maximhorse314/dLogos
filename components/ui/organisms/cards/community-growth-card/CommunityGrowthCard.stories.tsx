import type { Meta, StoryObj } from "@storybook/nextjs";
import { CommunityGrowthCard } from "./CommunityGrowthCard";

const meta: Meta<typeof CommunityGrowthCard> = {
  title: "Organisms/Cards/CommunityGrowthCard",
  component: CommunityGrowthCard,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A card component displaying community growth metrics with growth icon, avatar group, and engagement metrics.",
      },
    },
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="w-full max-w-md mx-auto p-8 bg-dld-black">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: "Build a Community, Not Just an Audience",
    description:
      "When listeners have a voice in your show, they stick around longer, engage deeper, and tell everyone they know",
    metrics: [
      { value: 15475, label: "Shares", prefix: "+" },
      { value: 3000000, label: "Views", prefix: "+" },
    ],
    avatars: [
      {
        src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100",
        alt: "User 1",
        name: "User 1",
      },
      {
        src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100",
        alt: "User 2",
        name: "User 2",
      },
      {
        src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100",
        alt: "User 3",
        name: "User 3",
      },
      {
        src: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100",
        alt: "User 4",
        name: "User 4",
      },
      {
        src: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100",
        alt: "User 5",
        name: "User 5",
      },
    ],
  },
};

