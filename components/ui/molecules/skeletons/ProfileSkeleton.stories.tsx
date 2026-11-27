import type { Meta, StoryObj } from "@storybook/nextjs";
import { ProfileSkeleton } from "./ProfileSkeleton";

const meta: Meta<typeof ProfileSkeleton> = {
  title: "Molecules/Skeletons/ProfileSkeleton",
  component: ProfileSkeleton,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A generic, reusable profile skeleton loader component for profile-like layouts (speakers, podcasts, users, etc.). Supports configurable avatar shapes (circle or rounded), customizable sizes, description lines, and optional icon display. Built using the Skeleton atom component with consistent styling and animation.",
      },
    },
    backgrounds: {
      default: "dark",
      values: [
        { name: "dark", value: "#272630" },
        { name: "light", value: "#ffffff" },
      ],
    },
  },
  tags: ["autodocs"],
  argTypes: {
    avatarVariant: {
      control: { type: "select" },
      options: ["circle", "rounded"],
      description: "Avatar shape variant - circle for speakers/users, rounded for podcasts",
    },
    avatarSize: {
      control: { type: "text" },
      description: "Avatar size using Tailwind classes (e.g., 'size-[120px]', 'size-[80px]')",
    },
    nameWidth: {
      control: { type: "text" },
      description: "Name skeleton width using Tailwind classes (e.g., 'w-32', 'w-40')",
    },
    subtitleWidth: {
      control: { type: "text" },
      description: "Subtitle skeleton width using Tailwind classes (e.g., 'w-24', 'w-32')",
    },
    descriptionLines: {
      control: { type: "number", min: 0, max: 5 },
      description: "Number of description/bio lines to display (0-5)",
    },
    showIcon: {
      control: { type: "boolean" },
      description: "Whether to show the X icon skeleton at the bottom",
    },
    className: {
      control: { type: "text" },
      description: "Additional CSS classes for the container",
    },
    skeletonBg: {
      control: { type: "text" },
      description: "Background color for skeleton elements using Tailwind classes",
    },
  },
  decorators: [
    (Story) => (
      <div className="w-full max-w-md mx-auto p-8 bg-gradient-to-br from-purple-900 to-purple-700 min-h-[500px] flex items-center justify-center">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    avatarVariant: "circle",
    nameWidth: "w-32",
    subtitleWidth: "w-24",
    descriptionLines: 2,
    showIcon: true,
  },
};

export const Speaker: Story = {
  args: {
    avatarVariant: "circle",
    nameWidth: "w-32",
    subtitleWidth: "w-24",
    descriptionLines: 2,
    showIcon: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Speaker skeleton with circular avatar, 2 description lines, and icon",
      },
    },
  },
};

export const Podcast: Story = {
  args: {
    avatarVariant: "rounded",
    nameWidth: "w-40",
    subtitleWidth: "w-32",
    descriptionLines: 3,
    showIcon: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Podcast skeleton with rounded avatar, 3 description lines, and icon",
      },
    },
  },
};

export const Compact: Story = {
  args: {
    avatarVariant: "circle",
    avatarSize: "size-[80px]",
    nameWidth: "w-24",
    subtitleWidth: "w-20",
    descriptionLines: 1,
    showIcon: false,
  },
  parameters: {
    docs: {
      description: {
        story: "Compact skeleton variant with smaller avatar and single description line, no icon",
      },
    },
  },
};

export const NoDescription: Story = {
  args: {
    avatarVariant: "circle",
    nameWidth: "w-32",
    subtitleWidth: "w-24",
    descriptionLines: 0,
    showIcon: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Skeleton without description lines, useful for minimal profile displays",
      },
    },
  },
};

export const LongDescription: Story = {
  args: {
    avatarVariant: "rounded",
    nameWidth: "w-40",
    subtitleWidth: "w-32",
    descriptionLines: 5,
    showIcon: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Skeleton with maximum description lines (5) for content-rich profiles",
      },
    },
  },
};

export const CustomStyling: Story = {
  args: {
    avatarVariant: "circle",
    nameWidth: "w-36",
    subtitleWidth: "w-28",
    descriptionLines: 2,
    showIcon: true,
    skeletonBg: "bg-blue-500/20",
    className: "min-h-[400px]",
  },
  parameters: {
    docs: {
      description: {
        story: "Skeleton with custom background color and container styling",
      },
    },
  },
};

