import type { Meta, StoryObj } from "@storybook/nextjs";
import { ActivityCarousel } from "./ActivityCarousel";
import type { ActivityItem } from "./ActivityCarousel.types";

const meta: Meta<typeof ActivityCarousel> = {
  title: "Organisms/Carousels/ActivityCarousel",
  component: ActivityCarousel,
  parameters: {
    layout: "padded",
    backgrounds: {
      default: "light",
      values: [
        { name: "light", value: "#f9fafb" },
        { name: "dark", value: "#111827" },
      ],
    },
  },
  tags: ["autodocs"],
  argTypes: {
    autoPlayInterval: {
      control: { type: "number", min: 10, max: 100, step: 5 },
      description: "Scroll speed in pixels per second",
    },
  },
};

export default meta;
type Story = StoryObj<typeof ActivityCarousel>;

// Mock activity data with mix of fans and celebrities
const mockActivities: ActivityItem[] = [
  {
    id: "act-1",
    name: "Lily Tang",
    action: "pledged $250",
    type: "pledge",
    time: "3m ago",
    avatar: "/faces/fans_1.png",
    detail: "\"This conversation could change how we think about AI regulation. Happy to support!\"",
  },
  {
    id: "act-2",
    name: "Mark Cuban",
    action: "shared to 8.2M followers",
    type: "share",
    time: "8m ago",
    avatar: "/faces/mark_cuban.jpg",
    isCelebrity: true,
    detail: "\"Finally, a platform bringing real dialogue to important topics. Everyone should check this out.\"",
  },
  {
    id: "act-3",
    name: "Noah Kim",
    action: "asked a question",
    type: "question",
    time: "12m ago",
    avatar: "/faces/fans_2.png",
    detail: "\"What's your take on open-source AI models vs. closed proprietary systems?\"",
  },
  {
    id: "act-4",
    name: "Barack Obama",
    action: "voted + boosted",
    type: "vote",
    time: "18m ago",
    avatar: "/faces/obama.jpg",
    isCelebrity: true,
    detail: "Voted for \"AI governance\" topic and boosted visibility by 3x",
  },
  {
    id: "act-5",
    name: "Priya Patel",
    action: "suggested AI ethics",
    type: "topic",
    time: "25m ago",
    avatar: "/faces/fans_3.png",
    detail: "\"We should discuss the ethical implications of AI in hiring decisions.\"",
  },
  {
    id: "act-6",
    name: "Beyoncé",
    action: "pledged $5,000",
    type: "pledge",
    time: "35m ago",
    avatar: "/faces/beyonce.png",
    isCelebrity: true,
    detail: "\"Art and technology are deeply connected. Supporting conversations that explore this.\"",
  },
];

export const Default: Story = {
  args: {
    activities: mockActivities,
    autoPlayInterval: 30,
  },
};

export const FastScroll: Story = {
  args: {
    activities: mockActivities,
    autoPlayInterval: 60,
  },
};

export const PledgesOnly: Story = {
  args: {
    activities: [
      { id: "1", name: "John Doe", action: "pledged $500", type: "pledge", time: "2m ago", avatar: "/faces/fans_1.png" },
      { id: "2", name: "Jane Smith", action: "pledged $1,000", type: "pledge", time: "5m ago", avatar: "/faces/fans_2.png" },
      { id: "3", name: "Bob Wilson", action: "pledged $250", type: "pledge", time: "8m ago", avatar: "/faces/fans_3.png" },
    ],
  },
};

export const VotesAndComments: Story = {
  args: {
    activities: [
      { id: "1", name: "Alice Brown", action: "voted for this topic", type: "vote", time: "1m ago", avatar: "/faces/fans_1.png" },
      { id: "2", name: "Charlie Davis", action: "left a comment", type: "comment", time: "3m ago", avatar: "/faces/fans_2.png" },
      { id: "3", name: "Diana Evans", action: "voted for this topic", type: "vote", time: "5m ago", avatar: "/faces/fans_3.png" },
      { id: "4", name: "Edward Fox", action: "replied to comment", type: "comment", time: "7m ago", avatar: "/faces/fans_4.png" },
    ],
  },
};

export const TopicSuggestions: Story = {
  args: {
    activities: [
      { id: "1", name: "Grace Hall", action: "suggested AI ethics", type: "topic", time: "10m ago", avatar: "/faces/fans_1.png" },
      { id: "2", name: "Henry Irving", action: "suggested climate action", type: "topic", time: "15m ago", avatar: "/faces/fans_2.png" },
      { id: "3", name: "Iris Jordan", action: "suggested education reform", type: "topic", time: "22m ago", avatar: "/faces/fans_3.png" },
    ],
  },
};

export const QuestionsAndShares: Story = {
  args: {
    activities: [
      { id: "1", name: "Kevin Lee", action: "asked about timing", type: "question", time: "4m ago", avatar: "/faces/fans_1.png" },
      { id: "2", name: "Laura Martin", action: "shared on Twitter", type: "share", time: "8m ago", avatar: "/faces/fans_2.png" },
      { id: "3", name: "Mike Nelson", action: "asked about speakers", type: "question", time: "12m ago", avatar: "/faces/fans_3.png" },
      { id: "4", name: "Nancy Owen", action: "shared with 5k followers", type: "share", time: "18m ago", avatar: "/faces/fans_4.png" },
    ],
  },
};

export const NoTitle: Story = {
  args: {
    activities: mockActivities.slice(0, 4),
  },
};

export const SingleItem: Story = {
  args: {
    activities: [mockActivities[0]],
  },
};

export const SlowScroll: Story = {
  args: {
    activities: mockActivities,
    autoPlayInterval: 15,
  },
};

// Dark mode decorator
export const DarkMode: Story = {
  args: {
    activities: mockActivities,
  },
  parameters: {
    backgrounds: { default: "dark" },
  },
  decorators: [
    (Story) => (
      <div className="dark bg-gray-950 p-6 rounded-xl">
        <Story />
      </div>
    ),
  ],
};

