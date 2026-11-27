import type { Meta, StoryObj } from "@storybook/nextjs";
import { FeaturesBanner } from "./FeaturesBanner";
import { FeatureItem } from "./FeaturesBanner.types";

const meta = {
  title: "Organisms/Banners/FeaturesBanner",
  component: FeaturesBanner,
  parameters: {
    layout: "padded",
  },
  tags: ["autodocs"],
  argTypes: {
    title: {
      control: "text",
      description: "Main banner title",
    },
    features: {
      control: "object",
      description: "Array of feature items to display",
    },
    ctaButton: {
      control: "object",
      description: "Optional CTA button configuration",
    },
    backgroundClassName: {
      control: "text",
      description: "Custom background gradient/color classes",
    },
    className: {
      control: "text",
      description: "Additional CSS classes",
    },
  },
} satisfies Meta<typeof FeaturesBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

// Mock features data
const podcastDistributionFeatures: FeatureItem[] = [
  {
    step: 1,
    icon: "check",
    title: "Ask Fans to Vote",
    description:
      "Launch a nomination campaign. Fans submit and vote for guests they want to hear.",
  },
  {
    step: 2,
    icon: "comment",
    title: "Simulate Dialogue",
    description:
      "Voting leads to deeper engagement. Fans then submit questions, suggest topics and, debate, choices, create buzz.",
  },
  {
    step: 3,
    icon: "trending",
    title: "Amplify Movement",
    description:
      "High vote counts = leverage. Approach guests with proof of audience demand.",
  },
];

const growthFeatures: FeatureItem[] = [
  {
    icon: "plant",
    title: "Start Small",
    description: "Begin with your core audience and build authentic connections.",
  },
  {
    icon: "lightning",
    title: "Scale Fast",
    description: "Leverage automation and AI to grow without burning out.",
  },
  {
    icon: "crown",
    title: "Dominate",
    description: "Establish authority in your niche with proven strategies.",
  },
];

export const Default: Story = {
  args: {
    title: "How to drive distribution for your podcast",
    features: podcastDistributionFeatures,
    ctaButton: {
      text: "GET STARTED",
      url: "/podcasts",
      variant: "primary",
    },
  },
};

export const WithoutStepNumbers: Story = {
  args: {
    title: "Grow Your Podcast in Three Phases",
    features: growthFeatures,
    ctaButton: {
      text: "START GROWING",
      url: "/podcasts",
      variant: "primary",
    },
  },
};

export const WithCustomGradient: Story = {
  args: {
    title: "Build Your Audience",
    features: podcastDistributionFeatures,
    ctaButton: {
      text: "LEARN MORE",
      url: "/podcasts",
      variant: "primaryDark",
    },
    backgroundClassName: "bg-gradient-to-r from-purple-900 via-violet-900 to-purple-800",
  },
};

export const WithJSXTitle: Story = {
  args: {
    title: (
      <>
        How to <em>drive distribution</em> for your podcast
      </>
    ),
    features: podcastDistributionFeatures,
    ctaButton: {
      text: "GET STARTED",
      url: "/podcasts",
      variant: "primary",
    },
  },
};

export const WithoutCTA: Story = {
  args: {
    title: "Three Steps to Success",
    features: podcastDistributionFeatures,
  },
};

export const TwoFeatures: Story = {
  args: {
    title: "Simple Two-Step Process",
    features: [
      {
        step: 1,
        icon: "check",
        title: "Engage Your Audience",
        description: "Build meaningful connections with your listeners.",
      },
      {
        step: 2,
        icon: "trending",
        title: "Grow Your Reach",
        description: "Expand your influence and impact.",
      },
    ],
    ctaButton: {
      text: "START NOW",
      url: "/podcasts",
      variant: "primary",
    },
  },
};

export const FourFeatures: Story = {
  args: {
    title: "Complete Growth Framework",
    features: [
      {
        step: 1,
        icon: "plant",
        title: "Foundation",
        description: "Build a solid base for growth.",
      },
      {
        step: 2,
        icon: "check",
        title: "Validation",
        description: "Test and validate your approach.",
      },
      {
        step: 3,
        icon: "lightning",
        title: "Acceleration",
        description: "Scale rapidly with proven methods.",
      },
      {
        step: 4,
        icon: "crown",
        title: "Mastery",
        description: "Achieve sustainable excellence.",
      },
    ],
    ctaButton: {
      text: "EXPLORE FRAMEWORK",
      url: "/podcasts",
      variant: "primary",
    },
  },
};

export const OpenInNewTab: Story = {
  args: {
    title: "External Resource",
    features: podcastDistributionFeatures,
    ctaButton: {
      text: "VISIT EXTERNAL SITE",
      url: "https://example.com",
      variant: "primary",
      openInNewTab: true,
    },
  },
};

