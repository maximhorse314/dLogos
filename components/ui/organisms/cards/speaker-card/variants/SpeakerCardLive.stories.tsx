import type { Meta, StoryObj } from "@storybook/nextjs";
import { SpeakerCardLive } from "./SpeakerCardLive";
import Text from "@/components/ui/atoms/typography/Text";

const meta: Meta<typeof SpeakerCardLive> = {
  title: "Organisms/Cards/SpeakerCard/Live",
  component: SpeakerCardLive,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: `
The Live variant of SpeakerCard is designed for displaying active or trending speaker content with enhanced visual features.

**Features:**
- Badge indicator for live/trending status
- Glassmorphism effect with backdrop blur
- Optional logo display
- Support for speaker and podcast side-by-side layout
- Fans information with avatar group
- Custom metric rendering via renderMetric prop
- Gold gradient borders on speaker avatar

**Use Cases:**
- Live nominations or trending speakers
- Active podcast discussions
- Featured speaker highlights
- Speaker cards with community engagement

**Props:**
- \`badge\`: Optional badge with label and icon (e.g., "Live", "Trending")
- \`logo\`: Optional logo image to display in top-right corner
- \`speakerPodcastSideBySide\`: When true, displays speaker and podcast using SpeakerCardSimple layout
- \`fansInfo\`: Object containing fan avatars and label for community display
- \`renderMetric\`: Custom function to render metrics instead of default metric display
- \`secondaryTitle\` and \`secondaryImage\`: Optional podcast/media information
        `,
      },
    },
  },
  tags: ["autodocs"],
};

export default meta;

type Story = StoryObj<typeof SpeakerCardLive>;

export const Default: Story = {
  args: {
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

export const HighVoteCount: Story = {
  args: {
    title: "Emma Wilson",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=400&h=400&fit=crop",
      alt: "Emma Wilson",
    },
    secondaryTitle: "Tech Leaders",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Tech Leaders",
    },
    metric: {
      value: 15789,
      label: "VOTES",
      icon: "check",
      formatter: (value) => {
        if (value >= 1000) {
          return `${(value / 1000).toFixed(1)}K`;
        }
        return value.toLocaleString();
      },
    },
    badge: {
      label: "Live Now",
      icon: "live",
    },
  },
};

export const CustomBadge: Story = {
  args: {
    title: "Michael Chen",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&h=400&fit=crop",
      alt: "Michael Chen",
    },
    secondaryTitle: "Innovation Podcast",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400&h=400&fit=crop",
      alt: "Innovation Podcast",
    },
    metric: {
      value: 8234,
      label: "VOTES",
      icon: "check",
    },
    badge: {
      label: "Trending Now",
      icon: "trending",
    },
  },
};

export const NoBadge: Story = {
  args: {
    title: "Sarah Thompson",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop",
      alt: "Sarah Thompson",
    },
    secondaryTitle: "Business Insights",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=400&h=400&fit=crop",
      alt: "Business Insights",
    },
    metric: {
      value: 5123,
      label: "VOTES",
      icon: "check",
    },
  },
};

export const CustomMetric: Story = {
  args: {
    title: "Alex Rodriguez",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Alex Rodriguez",
    },
    secondaryTitle: "Sports Talk",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Sports Talk",
    },
    metric: {
      value: 2500,
      label: "FANS",
      icon: "star",
    },
    badge: {
      label: "Live Session",
      icon: "live",
    },
  },
};

export const MultipleCards: Story = {
  render: () => (
    <div className="flex gap-6 flex-wrap">
      <SpeakerCardLive
        title="Speaker 1"
        primaryImage={{
          src: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400&h=400&fit=crop",
          alt: "Speaker 1",
        }}
        secondaryTitle="Podcast A"
        secondaryImage={{
          src: "https://images.unsplash.com/photo-1589903308904-1010c2294adc?w=400&h=400&fit=crop",
          alt: "Podcast A",
        }}
        metric={{
          value: 1234,
          label: "VOTES",
          icon: "check",
        }}
        badge={{
          label: "Live",
          icon: "live",
        }}
      />
      <SpeakerCardLive
        title="Speaker 2"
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
          value: 5678,
          label: "VOTES",
          icon: "check",
        }}
        badge={{
          label: "Live",
          icon: "live",
        }}
      />
    </div>
  ),
};

// New stories for extended features
export const WithLogo: Story = {
  args: {
    title: "Slavoj Zizek",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Slavoj Zizek",
    },
    secondaryTitle: "Armchair Expert",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Armchair Expert",
    },
    metric: {
      value: 3604,
      label: "VOTES",
      icon: "check",
    },
    logo: {
      src: "/images/logo_only.svg",
      alt: "dLogos",
      width: 40,
      height: 40,
    },
  },
};

export const WithSimpleVariant: Story = {
  args: {
    title: "Pavel Durov",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Pavel Durov",
    },
    secondaryTitle: "Lex Fridman",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Lex Fridman Podcast",
    },
    badge: {
      label: "TRENDING",
      icon: "trending",
    },
    speakerPodcastSideBySide: true,
  },
};

export const WithFansInfo: Story = {
  args: {
    title: "Slavoj Žižek",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Slavoj Žižek",
    },
    badge: {
      label: "TRENDING",
      icon: "trending",
    },
    metric: {
      value: 3745,
      label: "VOTES",
      icon: "check",
    },
    fansInfo: {
      fans: [
        { src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&h=100&fit=crop", alt: "Fan 1" },
        { src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&h=100&fit=crop", alt: "Fan 2" },
        { src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop", alt: "Fan 3" },
        { src: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&h=100&fit=crop", alt: "Fan 4" },
        { src: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop", alt: "Fan 5" },
      ],
      label: "+ 3,745 questions from fans",
    },
  },
};

export const WithAllFeatures: Story = {
  args: {
    title: "Pavel Durov",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Pavel Durov",
    },
    secondaryTitle: "Lex Fridman",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Lex Fridman Podcast",
    },
    badge: {
      label: "TRENDING",
      icon: "trending",
    },
    metric: {
      value: 58371,
      label: "VOTES",
      icon: "check",
    },
    speakerPodcastSideBySide: true,
    fansInfo: {
      fans: [
        { src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&h=100&fit=crop", alt: "Fan 1" },
        { src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&h=100&fit=crop", alt: "Fan 2" },
        { src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop", alt: "Fan 3" },
        { src: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&h=100&fit=crop", alt: "Fan 4" },
        { src: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop", alt: "Fan 5" },
      ],
      label: "+ 7,345 questions from fans",
    },
  },
};

export const WithCustomMetric: Story = {
  args: {
    title: "Slavoj Žižek",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Slavoj Žižek",
    },
    secondaryTitle: "Lex Fridman Podcast",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Lex Fridman Podcast",
    },
    badge: {
      label: "TRENDING",
      icon: "trending",
    },
    fansInfo: {
      fans: [
        { src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&h=100&fit=crop", alt: "Fan 1" },
        { src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&h=100&fit=crop", alt: "Fan 2" },
        { src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop", alt: "Fan 3" },
        { src: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&h=100&fit=crop", alt: "Fan 4" },
        { src: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop", alt: "Fan 5" },
      ],
      label: "+ 3,745 questions from fans",
    },
    renderMetric: () => (
      <div className="flex flex-col items-end">
        <Text variant="h4" className="text-dld-white">
          3
        </Text>
        <Text variant="bodyM" className="text-dld-gold1">
          Main insights
        </Text>
      </div>
    ),
  },
};

