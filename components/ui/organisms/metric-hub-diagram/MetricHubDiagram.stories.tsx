import type { Meta, StoryObj } from "@storybook/nextjs";
import { MetricHubDiagram } from "./MetricHubDiagram";

const meta: Meta<typeof MetricHubDiagram> = {
  title: "Organisms/MetricHubDiagram",
  component: MetricHubDiagram,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A hub-and-spoke diagram visualization that displays metrics around a central topic tag. Uses Tag component for the center and Text components for metric labels.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    topic: {
      control: "text",
      description: "The central topic label displayed in the Tag component",
    },
    metrics: {
      control: "object",
      description: "Array of metric nodes with label, value, and position",
    },
  },
  decorators: [
    (Story) => (
      <div className="w-full max-w-4xl mx-auto p-8 min-h-[400px]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    topic: "Nutrition",
    metrics: [
      {
        label: "COMMENTS",
        value: 348,
        position: "top-right",
      },
      {
        label: "NOMINEES",
        value: 35,
        position: "right",
      },
      {
        label: "QUESTIONS",
        value: 18,
        position: "bottom-right",
      },
      {
        label: "VOTES",
        value: 1240,
        position: "bottom-left",
      },
    ],
  },
};

export const Technology: Story = {
  args: {
    topic: "Technology",
    metrics: [
      {
        label: "COMMENTS",
        value: 1250,
        position: "top-right",
      },
      {
        label: "NOMINEES",
        value: 89,
        position: "right",
      },
      {
        label: "QUESTIONS",
        value: 42,
        position: "bottom-right",
      },
      {
        label: "VOTES",
        value: 3456,
        position: "bottom-left",
      },
    ],
  },
};

export const Health: Story = {
  args: {
    topic: "Health",
    metrics: [
      {
        label: "COMMENTS",
        value: 567,
        position: "top-right",
      },
      {
        label: "NOMINEES",
        value: 23,
        position: "right",
      },
      {
        label: "QUESTIONS",
        value: 15,
        position: "bottom-right",
      },
      {
        label: "VOTES",
        value: 892,
        position: "bottom-left",
      },
    ],
  },
};

export const WithLargeNumbers: Story = {
  args: {
    topic: "Education",
    metrics: [
      {
        label: "COMMENTS",
        value: 12500,
        position: "top-right",
      },
      {
        label: "NOMINEES",
        value: 450,
        position: "right",
      },
      {
        label: "QUESTIONS",
        value: 230,
        position: "bottom-right",
      },
      {
        label: "VOTES",
        value: 45678,
        position: "bottom-left",
      },
    ],
  },
};

