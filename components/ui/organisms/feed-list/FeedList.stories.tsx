import type { Meta, StoryObj } from "@storybook/nextjs";
import { FeedList } from "./FeedList";

const meta: Meta<typeof FeedList> = {
  title: "Organisms/FeedList",
  component: FeedList,
  parameters: {
    layout: "padded",
    backgrounds: {
      default: "dark",
      values: [
        { name: "dark", value: "#0e0b16" },
        { name: "light", value: "#ffffff" },
      ],
    },
  },
  tags: ["autodocs"],
  argTypes: {
    title: {
      control: "text",
      description: "Optional title/header text",
    },
  },
};

export default meta;
type Story = StoryObj<typeof FeedList>;

// Helper to generate timestamps
const getTimestamp = (daysAgo: number): string => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return date.toISOString();
};

export const Default: Story = {
  args: {
    title: "FOUND 3 AUDIENCE SUBMISSIONS",
    items: [
      {
        id: "1",
        text: "Nutrition myths that need debunking",
        count: 22,
        createdAt: getTimestamp(1),
      },
      {
        id: "2",
        text: "Would love an episode on plant-based nutrition for athletes",
        count: 142,
        createdAt: getTimestamp(4),
      },
      {
        id: "3",
        text: "Nutrition myths that need debunking",
        count: 352,
        createdAt: getTimestamp(5),
      },
    ],
  },
};

export const WithoutTitle: Story = {
  args: {
    items: [
      {
        id: "1",
        text: "First submission without title",
        count: 15,
        createdAt: getTimestamp(1),
      },
      {
        id: "2",
        text: "Second submission",
        count: 89,
        createdAt: getTimestamp(2),
      },
    ],
  },
};

export const SingleItem: Story = {
  args: {
    title: "FOUND 1 AUDIENCE SUBMISSION",
    items: [
      {
        id: "1",
        text: "Single submission item",
        count: 5,
        createdAt: getTimestamp(0),
      },
    ],
  },
};

export const ManyItems: Story = {
  args: {
    title: "FOUND 10 AUDIENCE SUBMISSIONS",
    items: Array.from({ length: 10 }, (_, i) => ({
      id: `item-${i + 1}`,
      text: `Submission item number ${i + 1} with some content`,
      count: Math.floor(Math.random() * 500) + 1,
      createdAt: getTimestamp(i),
    })),
  },
};

export const RecentItems: Story = {
  args: {
    title: "FOUND 3 RECENT SUBMISSIONS",
    items: [
      {
        id: "1",
        text: "Just submitted a few minutes ago",
        count: 1,
        createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(), // 5 minutes ago
      },
      {
        id: "2",
        text: "Submitted an hour ago",
        count: 12,
        createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(), // 1 hour ago
      },
      {
        id: "3",
        text: "Submitted 3 hours ago",
        count: 45,
        createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), // 3 hours ago
      },
    ],
  },
};

