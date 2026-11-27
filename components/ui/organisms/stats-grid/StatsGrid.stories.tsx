import type { Meta, StoryObj } from "@storybook/nextjs";
import { StatsGrid } from "./StatsGrid";

const meta: Meta<typeof StatsGrid> = {
  title: "Organisms/StatsGrid",
  component: StatsGrid,
  parameters: {
    layout: "padded",
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof StatsGrid>;

export const Default: Story = {
  args: {
    stats: [
      {
        icon: "users",
        value: 28543,
        label: "Active Voters",
      },
      {
        icon: "comment",
        value: 156,
        label: "New Suggestions",
      },
    ],
  },
};

