import type { Meta, StoryObj } from "@storybook/nextjs";
import { AudienceInsights } from "./AudienceInsights";

const meta: Meta<typeof AudienceInsights> = {
  title: "Organisms/AudienceInsights",
  component: AudienceInsights,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A component that displays audience insights with topic tabs, metric hub diagram, and audience submissions feed list.",
      },
    },
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="w-full max-w-7xl mx-auto p-8 bg-dld-black min-h-[600px]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

const mockTopics = [
  {
    topic: "Nutrition",
    metrics: [
      {
        label: "COMMENTS",
        value: 348,
        position: "top-right" as const,
      },
      {
        label: "NOMINEES",
        value: 35,
        position: "right" as const,
      },
      {
        label: "QUESTIONS",
        value: 18,
        position: "bottom-right" as const,
      },
      {
        label: "VOTES",
        value: 1240,
        position: "bottom-left" as const,
      },
    ],
    feedItems: [
      {
        id: "1",
        text: "Nutrition myths that need debunking",
        count: 22,
        createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: "2",
        text: "Would love an episode on plant-based nutrition for athletes",
        count: 142,
        createdAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: "3",
        text: "Nutrition myths that need debunking",
        count: 352,
        createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
  },
  {
    topic: "AI Ethics",
    metrics: [
      {
        label: "COMMENTS",
        value: 567,
        position: "top-right" as const,
      },
      {
        label: "NOMINEES",
        value: 42,
        position: "right" as const,
      },
      {
        label: "QUESTIONS",
        value: 28,
        position: "bottom-right" as const,
      },
      {
        label: "VOTES",
        value: 1890,
        position: "bottom-left" as const,
      },
    ],
    feedItems: [
      {
        id: "4",
        text: "How do we ensure AI doesn't perpetuate bias?",
        count: 89,
        createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: "5",
        text: "The ethics of AI in healthcare",
        count: 234,
        createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
  },
  {
    topic: "Finance",
    metrics: [
      {
        label: "COMMENTS",
        value: 234,
        position: "top-right" as const,
      },
      {
        label: "NOMINEES",
        value: 18,
        position: "right" as const,
      },
      {
        label: "QUESTIONS",
        value: 12,
        position: "bottom-right" as const,
      },
      {
        label: "VOTES",
        value: 567,
        position: "bottom-left" as const,
      },
    ],
    feedItems: [
      {
        id: "6",
        text: "Cryptocurrency regulations and their impact",
        count: 156,
        createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
  },
];

export const Default: Story = {
  args: {
    topics: mockTopics,
    defaultTopic: "Nutrition",
  },
};

export const WithMultipleTopics: Story = {
  args: {
    topics: [
      ...mockTopics,
      {
        topic: "Climate",
        metrics: [
          {
            label: "COMMENTS",
            value: 890,
            position: "top-right" as const,
          },
          {
            label: "NOMINEES",
            value: 67,
            position: "right" as const,
          },
          {
            label: "QUESTIONS",
            value: 45,
            position: "bottom-right" as const,
          },
          {
            label: "VOTES",
            value: 2345,
            position: "bottom-left" as const,
          },
        ],
        feedItems: [
          {
            id: "7",
            text: "Renewable energy solutions for developing countries",
            count: 445,
            createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
          },
          {
            id: "8",
            text: "Carbon offset programs: do they work?",
            count: 278,
            createdAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString(),
          },
        ],
      },
      {
        topic: "Politic",
        metrics: [
          {
            label: "COMMENTS",
            value: 1234,
            position: "top-right" as const,
          },
          {
            label: "NOMINEES",
            value: 89,
            position: "right" as const,
          },
          {
            label: "QUESTIONS",
            value: 56,
            position: "bottom-right" as const,
          },
          {
            label: "VOTES",
            value: 3456,
            position: "bottom-left" as const,
          },
        ],
        feedItems: [
          {
            id: "9",
            text: "The future of democracy in the digital age",
            count: 678,
            createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
          },
        ],
      },
    ],
    defaultTopic: "Nutrition",
  },
};

export const EmptyFeedList: Story = {
  args: {
    topics: [
      {
        topic: "Technology",
        metrics: [
          {
            label: "COMMENTS",
            value: 0,
            position: "top-right" as const,
          },
          {
            label: "NOMINEES",
            value: 0,
            position: "right" as const,
          },
          {
            label: "QUESTIONS",
            value: 0,
            position: "bottom-right" as const,
          },
          {
            label: "VOTES",
            value: 0,
            position: "bottom-left" as const,
          },
        ],
        feedItems: [],
      },
    ],
  },
};

