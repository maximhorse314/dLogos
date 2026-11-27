import type { Meta, StoryObj } from "@storybook/nextjs";
import { SpeakerCard } from "./SpeakerCard";
import type { SpeakerCardProps } from "./SpeakerCard.types";

const meta: Meta<SpeakerCardProps> = {
  title: "Organisms/Cards/SpeakerCard",
  component: SpeakerCard,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: "A versatile speaker card component with multiple variants. Displays speaker information along with podcast/media details, vote counts, and interactive elements. Supports hero, standard, simple, trending, live, and basic variants with customizable metrics, actions, badges, and avatar groups.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: { type: "select" },
      options: ["hero", "standard", "simple", "trending", "live", "basic"],
      description: "The visual variant of the speaker card",
    },
  },
};

export default meta;
type Story = StoryObj<SpeakerCardProps>;

// Mock data for fan avatars
const mockFanAvatars = [
  {
    src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop",
    alt: "John Doe",
    name: "John Doe",
  },
  {
    src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&h=100&fit=crop",
    alt: "Jane Smith",
    name: "Jane Smith",
  },
  {
    src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&h=100&fit=crop",
    alt: "Mike Johnson",
    name: "Mike Johnson",
  },
  {
    src: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&h=100&fit=crop",
    alt: "Sarah Wilson",
    name: "Sarah Wilson",
  },
  {
    src: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100&h=100&fit=crop",
    alt: "David Brown",
    name: "David Brown",
  },
  {
    src: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop",
    alt: "Lisa Davis",
    name: "Lisa Davis",
  },
];

export const StandardVoting: Story = {
  args: {
    variant: "standard" as const,
    title: "Alex Thompson",
    subtitle: "AI Researcher & Philosopher",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Alex Thompson",
    },
    secondaryTitle: "Tech Talks Podcast",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400&h=400&fit=crop",
      alt: "Tech Talks Podcast",
    },
    metric: {
      value: 1234,
      label: "VOTES",
      icon: "check",
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primary",
    },
  },
};

export const StandardFans: Story = {
  args: {
    variant: "standard" as const,
    title: "Sarah Chen",
    subtitle: "CEO of TechCorp",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop",
      alt: "Sarah Chen",
    },
    secondaryTitle: "Business Insights",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Business Insights",
    },
    avatarGroup: {
      avatars: mockFanAvatars,
      max: 5,
      label: "+1470 Fans",
    },
  },
};

export const HeroVoting: Story = {
  args: {
    variant: "hero" as const,
    title: "Michael Rodriguez",
    subtitle: "Entrepreneur & Investor",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&h=400&fit=crop",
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
  },
};

export const LiveNomination: Story = {
  args: {
    variant: "live" as const,
    title: "David Kim",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400&h=400&fit=crop",
      alt: "David Kim",
    },
    secondaryTitle: "Founders Talk",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1589903308904-1010c2294adc?w=400&h=400&fit=crop",
      alt: "Founders Talk",
    },
    metric: {
      value: 3456,
      label: "VOTES",
      icon: "check",
    },
    badge: {
      label: "Live Nominations",
      icon: "live",
    },
  },
};

export const Basic: Story = {
  args: {
    variant: "basic" as const,
    name: "Slavoj Zizek",
    caption: "Slovenian philosopher",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Slavoj Zizek",
    avatarSize: "xl",
  },
};

export const BasicWithoutCaption: Story = {
  args: {
    variant: "basic" as const,
    name: "Sam Altman",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Sam Altman",
    avatarSize: "xl",
  },
};

export const BasicClickable: Story = {
  args: {
    variant: "basic" as const,
    name: "Elon Musk",
    caption: "CEO of Tesla and SpaceX",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Elon Musk",
    avatarSize: "xl",
    onClick: () => {
      console.log("Card clicked");
    },
  },
};