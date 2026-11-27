import type { Meta, StoryObj } from "@storybook/nextjs";
import { MetricCard } from "./MetricCard";

const meta: Meta<typeof MetricCard> = {
  title: "Molecules/Cards/MetricCard",
  component: MetricCard,
  parameters: {
    layout: "padded",
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof MetricCard>;

export const Default: Story = {
  args: {
    icon: "users",
    value: 28543,
    label: "Active Voters",
  },
};

export const WithComments: Story = {
  args: {
    icon: "comment",
    value: 156,
    label: "New Suggestions",
  },
};

export const MultipleCards: Story = {
  render: () => (
    <div className="flex gap-4">
      <MetricCard icon="users" value={28543} label="Active Voters" />
      <MetricCard icon="comment" value={156} label="New Suggestions" />
    </div>
  ),
};

