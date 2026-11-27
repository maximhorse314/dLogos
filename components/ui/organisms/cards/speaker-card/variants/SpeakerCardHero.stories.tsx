import type { Meta, StoryObj } from "@storybook/nextjs";
import { SpeakerCardHero } from "./SpeakerCardHero";

const meta: Meta<typeof SpeakerCardHero> = {
  title: "Organisms/Cards/SpeakerCard/Hero",
  component: SpeakerCardHero,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: "Hero variant of speaker card with full background image and overlay content.",
      },
    },
  },
};

export default meta;

type Story = StoryObj<typeof SpeakerCardHero>;

export const Default: Story = {
  args: {
    title: "Michael Rodriguez",
    subtitle: "Entrepreneur & Investor",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=800&h=600&fit=crop",
      alt: "Michael Rodriguez",
    },
    secondaryTitle: "Innovation Hour",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=400&h=400&fit=crop",
      alt: "Innovation Hour",
    },
    metric: {
      value: 5678,
      label: "VOTES",
      icon: "check",
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primary",
    },
    className: "w-[600px] h-[400px]",
  },
};

export const WithDescription: Story = {
  args: {
    title: "Sarah Chen",
    subtitle: "AI Researcher",
    description: "Leading expert in machine learning and neural networks",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=800&h=600&fit=crop",
      alt: "Sarah Chen",
    },
    secondaryTitle: "Tech Talks",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400&h=400&fit=crop",
      alt: "Tech Talks",
    },
    metric: {
      value: 12450,
      label: "VOTES",
      icon: "check",
      formatter: (value) => {
        if (value >= 1000) {
          return `${(value / 1000).toFixed(1)}K`;
        }
        return value.toLocaleString();
      },
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primary",
    },
    className: "w-[600px] h-[400px]",
  },
};

export const NoAction: Story = {
  args: {
    title: "David Kim",
    subtitle: "Venture Capitalist",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=800&h=600&fit=crop",
      alt: "David Kim",
    },
    secondaryTitle: "Startup Stories",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Startup Stories",
    },
    metric: {
      value: 3200,
      label: "VOTES",
      icon: "check",
    },
    className: "w-[600px] h-[400px]",
  },
};

export const CustomMetric: Story = {
  args: {
    title: "Emma Watson",
    subtitle: "Climate Activist",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=800&h=600&fit=crop",
      alt: "Emma Watson",
    },
    secondaryTitle: "Future Forward",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=400&h=400&fit=crop",
      alt: "Future Forward",
    },
    metric: {
      value: 850,
      label: "SUPPORTERS",
      icon: "star",
    },
    action: {
      label: "SUPPORT NOW",
      url: "/support",
      variant: "primary",
    },
    className: "w-[600px] h-[400px]",
  },
};

export const LargeNumbers: Story = {
  args: {
    title: "Alex Johnson",
    subtitle: "Tech Influencer",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=800&h=600&fit=crop",
      alt: "Alex Johnson",
    },
    secondaryTitle: "Digital Disruption",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1589903308904-1010c2294adc?w=400&h=400&fit=crop",
      alt: "Digital Disruption",
    },
    metric: {
      value: 125000,
      label: "VOTES",
      icon: "check",
      formatter: (value) => {
        if (value >= 1000000) {
          return `${(value / 1000000).toFixed(1)}M`;
        }
        if (value >= 1000) {
          return `${(value / 1000).toFixed(0)}K`;
        }
        return value.toLocaleString();
      },
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primary",
    },
    className: "w-[600px] h-[400px]",
  },
};
