import type { Meta, StoryObj } from "@storybook/nextjs";
import { SpeakerCardTrending } from "./SpeakerCardTrending";

const meta: Meta<typeof SpeakerCardTrending> = {
  title: "Organisms/Cards/SpeakerCard/Trending",
  component: SpeakerCardTrending,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: "Trending variant of speaker card with progress bar, badge, avatar group, and action button.",
      },
    },
  },
};

export default meta;

type Story = StoryObj<typeof SpeakerCardTrending>;

const mockAvatars = [
  {
    src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop",
    alt: "User 1",
    name: "User 1",
  },
  {
    src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&h=100&fit=crop",
    alt: "User 2",
    name: "User 2",
  },
  {
    src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&h=100&fit=crop",
    alt: "User 3",
    name: "User 3",
  },
  {
    src: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&h=100&fit=crop",
    alt: "User 4",
    name: "User 4",
  },
  {
    src: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100&h=100&fit=crop",
    alt: "User 5",
    name: "User 5",
  },
];

export const Default: Story = {
  args: {
    title: "Sarah Chen",
    subtitle: "on Tech Insights",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop",
      alt: "Sarah Chen",
    },
    secondaryTitle: "Tech Insights",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Tech Insights",
    },
    metric: {
      value: 8500,
      label: "Votes",
      icon: "check",
    },
    badge: {
      label: "Trending",
      icon: "trending",
    },
    progress: {
      current: 70,
      max: 100,
      variant: "gold",
    },
    avatarGroup: {
      avatars: mockAvatars,
      max: 5,
      label: "+850 comments",
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primaryDark",
    },
    className: "max-w-md",
  },
};

export const HighProgress: Story = {
  args: {
    title: "Michael Rodriguez",
    subtitle: "on Innovation Hour",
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
      value: 15000,
      label: "Votes",
      icon: "check",
      formatter: (value) => `${(value / 1000).toFixed(1)}K`,
    },
    badge: {
      label: "Trending",
      icon: "trending",
    },
    progress: {
      current: 95,
      max: 100,
      variant: "gold",
    },
    avatarGroup: {
      avatars: mockAvatars,
      max: 5,
      label: "+1500 comments",
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primaryDark",
    },
    className: "max-w-md",
  },
};

export const LowProgress: Story = {
  args: {
    title: "Emma Watson",
    subtitle: "on Future Forward",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=400&h=400&fit=crop",
      alt: "Emma Watson",
    },
    secondaryTitle: "Future Forward",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400&h=400&fit=crop",
      alt: "Future Forward",
    },
    metric: {
      value: 2500,
      label: "Votes",
      icon: "check",
    },
    badge: {
      label: "Trending",
      icon: "trending",
    },
    progress: {
      current: 25,
      max: 100,
      variant: "gold",
    },
    avatarGroup: {
      avatars: mockAvatars.slice(0, 3),
      max: 5,
      label: "+250 comments",
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primaryDark",
    },
    className: "max-w-md",
  },
};

export const NoAvatars: Story = {
  args: {
    title: "Alex Kim",
    subtitle: "on Startup Stories",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Alex Kim",
    },
    secondaryTitle: "Startup Stories",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1589903308904-1010c2294adc?w=400&h=400&fit=crop",
      alt: "Startup Stories",
    },
    metric: {
      value: 4200,
      label: "Votes",
      icon: "check",
    },
    badge: {
      label: "Trending",
      icon: "trending",
    },
    progress: {
      current: 60,
      max: 100,
      variant: "gold",
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primaryDark",
    },
    className: "max-w-md",
  },
};

export const NoBadge: Story = {
  args: {
    title: "Lisa Chen",
    subtitle: "on Business Insights",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&h=400&fit=crop",
      alt: "Lisa Chen",
    },
    secondaryTitle: "Business Insights",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Business Insights",
    },
    metric: {
      value: 6700,
      label: "Votes",
      icon: "check",
    },
    progress: {
      current: 55,
      max: 100,
      variant: "gold",
    },
    avatarGroup: {
      avatars: mockAvatars,
      max: 5,
      label: "+670 comments",
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primaryDark",
    },
    className: "max-w-md",
  },
};

export const CustomMetric: Story = {
  args: {
    title: "David Park",
    subtitle: "on Sports Talk",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400&h=400&fit=crop",
      alt: "David Park",
    },
    secondaryTitle: "Sports Talk",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=400&h=400&fit=crop",
      alt: "Sports Talk",
    },
    metric: {
      value: 3200,
      label: "Supporters",
      icon: "star",
    },
    badge: {
      label: "Hot Topic",
      icon: "trending",
    },
    progress: {
      current: 40,
      max: 100,
      variant: "gold",
    },
    avatarGroup: {
      avatars: mockAvatars,
      max: 5,
      label: "+320 fans",
    },
    action: {
      label: "SUPPORT",
      url: "/support",
      variant: "primaryDark",
    },
    className: "max-w-md",
  },
};

export const MultipleCards: Story = {
  render: () => (
    <div className="flex flex-col gap-6 max-w-2xl">
      <SpeakerCardTrending
        title="Speaker 1"
        subtitle="on Podcast A"
        primaryImage={{
          src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
          alt: "Speaker 1",
        }}
        secondaryTitle="Podcast A"
        secondaryImage={{
          src: "https://images.unsplash.com/photo-1589903308904-1010c2294adc?w=400&h=400&fit=crop",
          alt: "Podcast A",
        }}
        metric={{
          value: 5000,
          label: "Votes",
          icon: "check",
        }}
        badge={{
          label: "Trending",
          icon: "trending",
        }}
        progress={{
          current: 80,
          max: 100,
        }}
        action={{
          label: "VOTE NOW",
          url: "/vote",
          variant: "primaryDark",
        }}
      />
      <SpeakerCardTrending
        title="Speaker 2"
        subtitle="on Podcast B"
        primaryImage={{
          src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop",
          alt: "Speaker 2",
        }}
        secondaryTitle="Podcast B"
        secondaryImage={{
          src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
          alt: "Podcast B",
        }}
        metric={{
          value: 3500,
          label: "Votes",
          icon: "check",
        }}
        badge={{
          label: "Trending",
          icon: "trending",
        }}
        progress={{
          current: 45,
          max: 100,
        }}
        action={{
          label: "VOTE NOW",
          url: "/vote",
          variant: "primaryDark",
        }}
      />
    </div>
  ),
};

