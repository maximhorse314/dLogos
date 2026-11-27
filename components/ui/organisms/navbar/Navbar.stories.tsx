import type { Meta, StoryObj } from "@storybook/nextjs";
import Navbar from "./Navbar";

const meta: Meta<typeof Navbar> = {
  title: "Organisms/Navbar",
  component: Navbar,
  parameters: {
    layout: "fullscreen",
    backgrounds: {
      default: "dark",
    },
    docs: {
      description: {
        component: "Main navigation bar component with logo, search, notifications, theme toggle, and user authentication controls. Features responsive design with mobile menu, Web3 wallet integration, and dynamic user status display.",
      },
    },
  },
  tags: ["autodocs"],
};

export default meta;

type Story = StoryObj<typeof Navbar>;

export const Default: Story = {
  args: {},
};

export const WithCustomClassName: Story = {
  args: {
    className: "bg-dld-darkGrey border-b border-dld-white/10",
  },
};

export const WithBackground: Story = {
  args: {
    className: "bg-dld-black/50 backdrop-blur-sm",
  },
};

export const Mobile: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  args: {},
};

export const Tablet: Story = {
  parameters: {
    viewport: {
      defaultViewport: "tablet",
    },
  },
  args: {},
};

export const Desktop: Story = {
  parameters: {
    viewport: {
      defaultViewport: "desktop",
    },
  },
  args: {},
};

export const WithPadding: Story = {
  args: {
    className: "px-6 py-8",
  },
};

export const Compact: Story = {
  args: {
    className: "py-2",
  },
};
