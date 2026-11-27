import type { Meta, StoryObj } from "@storybook/nextjs";
import { EngagementDiagram } from "./EngagementDiagram";

const meta: Meta<typeof EngagementDiagram> = {
  title: "Organisms/EngagementDiagram",
  component: EngagementDiagram,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A diagram component showing engagement metrics around a central speaker with connected attendees.",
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
    title: "Prove Your Audience is Engaged",
    description:
      "Show sponsors and guests what download numbers can't capture—thousands of votes, hundreds of questions, and verified community interest",
    speakerName: "Slavoj Žižek",
    speakerImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200",
      alt: "Slavoj Žižek",
    },
    metrics: [
      { icon: "comment", value: 1443, position: "top" },
      { icon: "share", value: 1786, position: "bottom-left" },
      { icon: "heart", value: 1545, position: "bottom-right" },
    ],
    attendees: [
      {
        id: "1",
        avatarUrl: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100",
      },
      {
        id: "2",
        avatarUrl: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100",
      },
      {
        id: "3",
        avatarUrl: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100",
      },
      {
        id: "4",
        avatarUrl: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100",
      },
    ],
  },
};

