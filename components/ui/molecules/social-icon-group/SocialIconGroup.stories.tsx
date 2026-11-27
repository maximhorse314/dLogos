import type { Meta, StoryObj } from "@storybook/nextjs";
import { SocialIconGroup } from "./SocialIconGroup";

const meta: Meta<typeof SocialIconGroup> = {
  title: "Molecules/SocialIconGroup",
  component: SocialIconGroup,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "A group of social media icons displayed in a row.",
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
    icons: [
      { variant: "x", label: "X" },
      { variant: "tiktok", label: "TikTok" },
      { variant: "discord", label: "Discord" },
      { variant: "instagram", label: "Instagram" },
      { variant: "reddit", label: "Reddit" },
      { variant: "youtube", label: "YouTube" },
    ],
  },
};

export const WithoutLabels: Story = {
  args: {
    icons: [
      { variant: "x" },
      { variant: "tiktok" },
      { variant: "discord" },
      { variant: "instagram" },
      { variant: "reddit" },
      { variant: "youtube" },
    ],
  },
};

