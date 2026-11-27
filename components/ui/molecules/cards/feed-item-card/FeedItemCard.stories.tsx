import type { Meta, StoryObj } from "@storybook/nextjs";
import { FeedItemCard } from "./FeedItemCard";

const meta: Meta<typeof FeedItemCard> = {
  title: "Molecules/Cards/FeedItemCard",
  component: FeedItemCard,
  parameters: {
    layout: "centered",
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
    text: {
      control: "text",
      description: "The main content/text of the feed item",
    },
    count: {
      control: "number",
      description: "Count value to display",
    },
    label: {
      control: "text",
      description: "Label for the count (default: 'UPVOTES')",
    },
    timeAgo: {
      control: "text",
      description: "Time ago text (e.g., '1 DAY AGO', '4 DAYS AGO')",
    },
  },
};

export default meta;
type Story = StoryObj<typeof FeedItemCard>;

export const Default: Story = {
  args: {
    text: "Nutrition myths that need debunking",
    count: 22,
    timeAgo: "1 DAY AGO",
  },
};

export const HighUpvotes: Story = {
  args: {
    text: "Would love an episode on plant-based nutrition for athletes",
    count: 142,
    timeAgo: "4 DAYS AGO",
  },
};

export const VeryHighUpvotes: Story = {
  args: {
    text: "Nutrition myths that need debunking",
    count: 352,
    timeAgo: "5 DAYS AGO",
  },
};

export const LongText: Story = {
  args: {
    text: "This is a much longer submission text that might wrap to multiple lines and should still look good in the card layout with proper spacing and readability.",
    count: 89,
    timeAgo: "2 DAYS AGO",
  },
};

export const SingleUpvote: Story = {
  args: {
    text: "New submission with minimal engagement",
    count: 1,
    timeAgo: "JUST NOW",
  },
};

export const CustomLabel: Story = {
  args: {
    text: "Custom label example",
    count: 123,
    label: "LIKES",
    timeAgo: "3 DAYS AGO",
  },
};

