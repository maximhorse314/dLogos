import type { Meta, StoryObj } from "@storybook/nextjs";
import { PodcasterBanner } from "./PodcasterBanner";

const meta: Meta<typeof PodcasterBanner> = {
  title: "Organisms/Banners/PodcasterBanner",
  component: PodcasterBanner,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "A dynamic banner component for podcasters with customizable title, description, kicker, and call-to-action buttons. Includes responsive background with gradient on mobile and image on desktop.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    kicker: {
      control: "text",
      description: "Optional label displayed above the title (e.g., 'FOR PODCASTERS')",
    },
    title: {
      control: "text",
      description: "Main heading text or React node with custom formatting",
    },
    description: {
      control: "text",
      description: "Descriptive text displayed below the title",
    },
    primaryButton: {
      control: "object",
      description: "Primary call-to-action button configuration",
    },
    secondaryButton: {
      control: "object",
      description: "Optional secondary button configuration",
    },
    className: {
      control: "text",
      description: "Additional CSS classes for the banner container",
    },
  },
};

export default meta;

type Story = StoryObj<typeof PodcasterBanner>;

export const Default: Story = {
  args: {
    kicker: "FOR PODCASTERS",
    title: (
      <>
        Engaged <span className="text-dld-goldInk">fans</span> = more{" "}
        <span className="text-dld-goldInk">reach</span>, more{" "}
        <span className="text-dld-goldInk">growth</span>
      </>
    ),
    description: "dLogos makes it simple to scale your podcast through fan-driven promotion",
    primaryButton: {
      text: "GROW YOUR PODCAST",
      url: "https://airtable.com/appuKgKGDerUsi0cl/pag3yJftGtFeD3390/form",
      variant: "primaryDark",
      openInNewTab: true,
    },
    secondaryButton: {
      text: "LEARN MORE",
      url: "/podcasters",
      variant: "secondary",
    },
  },
};

export const WithoutKicker: Story = {
  args: {
    title: "Transform Your Podcast Growth",
    description: "Join thousands of podcasters who are scaling their audience with dLogos",
    primaryButton: {
      text: "GET STARTED",
      url: "/signup",
      variant: "primaryDark",
    },
    secondaryButton: {
      text: "VIEW PRICING",
      url: "/pricing",
      variant: "secondary",
    },
  },
};

export const WithSimpleTitle: Story = {
  args: {
    kicker: "NEW FEATURE",
    title: "AI-Powered Audience Insights",
    description: "Understand your listeners better with advanced analytics and recommendations",
    primaryButton: {
      text: "EXPLORE NOW",
      url: "/features/insights",
      variant: "primaryDark",
    },
  },
};

export const WithCustomClassName: Story = {
  args: {
    kicker: "FOR PODCASTERS",
    title: "Maximize Your Impact",
    description: "Reach more listeners and grow your community effortlessly",
    primaryButton: {
      text: "START TODAY",
      url: "/start",
      variant: "primaryDark",
    },
    secondaryButton: {
      text: "CONTACT US",
      url: "/contact",
      variant: "secondary",
    },
    className: "max-w-4xl mx-auto",
  },
};

export const SingleButton: Story = {
  args: {
    kicker: "LIMITED OFFER",
    title: "Premium Access for Early Adopters",
    description: "Be among the first to experience our revolutionary podcast growth platform",
    primaryButton: {
      text: "CLAIM YOUR SPOT",
      url: "https://example.com/early-access",
      variant: "primaryDark",
      openInNewTab: true,
    },
  },
};
