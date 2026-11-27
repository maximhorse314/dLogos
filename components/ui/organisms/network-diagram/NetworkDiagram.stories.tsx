import type { Meta, StoryObj } from "@storybook/nextjs";
import { NetworkDiagram } from "./NetworkDiagram";

const meta = {
  title: "Organisms/NetworkDiagram",
  component: NetworkDiagram,
  parameters: {
    layout: "padded",
    backgrounds: {
      default: "dark",
      values: [
        { name: "dark", value: "#0e0b16" },
        { name: "light", value: "#ffffff" },
      ],
    },
  },
  tags: ["autodocs"],
  argTypes: {
    speakerName: {
      control: "text",
      description: "Name of the speaker/person",
    },
    podcastName: {
      control: "text",
      description: "Name of the podcast/show",
    },
  },
  decorators: [
    (Story) => (
      <div className="w-full max-w-6xl mx-auto p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NetworkDiagram>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    speakerName: "Slavoj Zizek",
    speakerImage: {
      src: "https://randomuser.me/api/portraits/men/32.jpg",
      alt: "Slavoj Zizek",
      size: "xl",
    },
    podcastName: "Armchair Expert",
    podcastImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=200&h=200&fit=crop",
      alt: "Armchair Expert Podcast",
      size: "md",
    },
    metrics: [
      {
        value: 3604,
        label: "VOTES",
        icon: "check",
      },
    ],
    badge: {
      label: "LIVE",
      icon: "live",
    },
    attendees: [
      {
        id: "1",
        avatarUrl: "https://randomuser.me/api/portraits/women/44.jpg",
      },
      {
        id: "2",
        avatarUrl: "https://randomuser.me/api/portraits/men/52.jpg",
      },
      {
        id: "3",
        avatarUrl: "https://randomuser.me/api/portraits/women/65.jpg",
      },
    ],
  },
};

export const HighEngagement: Story = {
  args: {
    speakerName: "Jane Goodall",
    speakerImage: {
      src: "https://randomuser.me/api/portraits/women/68.jpg",
      alt: "Jane Goodall",
      size: "xl",
    },
    podcastName: "The Tim Ferriss Show",
    podcastImage: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=200&h=200&fit=crop",
      alt: "The Tim Ferriss Show",
      size: "md",
    },
    metrics: [
      {
        value: 15240,
        label: "VOTES",
        icon: "check",
      },
    ],
    badge: {
      label: "TRENDING",
      icon: "featured",
    },
    attendees: [
      {
        id: "1",
        avatarUrl: "https://randomuser.me/api/portraits/men/22.jpg",
      },
      {
        id: "2",
        avatarUrl: "https://randomuser.me/api/portraits/women/33.jpg",
      },
      {
        id: "3",
        avatarUrl: "https://randomuser.me/api/portraits/men/44.jpg",
      },
    ],
  },
};

export const NewNomination: Story = {
  args: {
    speakerName: "Neil deGrasse Tyson",
    speakerImage: {
      src: "https://randomuser.me/api/portraits/men/75.jpg",
      alt: "Neil deGrasse Tyson",
      size: "xl",
    },
    podcastName: "Joe Rogan Experience",
    podcastImage: {
      src: "https://images.unsplash.com/photo-1589903308904-1010c2294adc?w=200&h=200&fit=crop",
      alt: "Joe Rogan Experience",
      size: "md",
    },
    metrics: [
      {
        value: 440,
        label: "VOTES",
        icon: "check",
      },
    ],
    badge: {
      label: "NEW",
      icon: "featured",
    },
    attendees: [
      {
        id: "1",
        avatarUrl: "https://randomuser.me/api/portraits/women/12.jpg",
      },
      {
        id: "2",
        avatarUrl: "https://randomuser.me/api/portraits/men/8.jpg",
      },
    ],
  },
};

export const WithoutBadge: Story = {
  args: {
    speakerName: "Brené Brown",
    speakerImage: {
      src: "https://randomuser.me/api/portraits/women/90.jpg",
      alt: "Brené Brown",
      size: "xl",
    },
    podcastName: "Unlocking Us",
    podcastImage: {
      src: "https://images.unsplash.com/photo-1590859808308-3d2d9c515b1a?w=200&h=200&fit=crop",
      alt: "Unlocking Us",
      size: "md",
    },
    metrics: [
      {
        value: 2580,
        label: "VOTES",
        icon: "check",
      },
    ],
    attendees: [],
  },
};

