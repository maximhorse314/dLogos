import type { Meta, StoryObj } from "@storybook/nextjs";
import { SocialFeedConnector } from "./SocialFeedConnector";

const meta: Meta<typeof SocialFeedConnector> = {
  title: "Molecules/SocialFeedConnector",
  component: SocialFeedConnector,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A component that renders social icons with SVG connector lines to a feed list.",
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
    socialIcons: [
      { variant: "x" },
      { variant: "tiktok" },
      { variant: "discord" },
      { variant: "instagram" },
      { variant: "reddit" },
      { variant: "youtube" },
    ],
  },
};

