import type { Meta, StoryObj } from "@storybook/nextjs";
import { ShowcaseCover } from "./ShowcaseCover";
import { mockComments } from "@/data/mockComments";

const meta: Meta<typeof ShowcaseCover> = {
  title: "Organisms/Showcase/ShowcaseCover",
  component: ShowcaseCover,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "A versatile showcase cover organism for displaying media content (podcasts, speakers, products) with nominees/participants, comments, metrics, and action buttons. Features a three-column layout with top section, center image, and content sections on the right.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    topSection: {
      control: { type: "object" },
      description: "Top section with icon, label, and avatars",
    },
    image: {
      control: { type: "object" },
      description: "Center showcase image",
    },
    comments: {
      control: { type: "object" },
      description: "Comments section configuration",
    },
    metric: {
      control: { type: "object" },
      description: "Metrics with optional progress bar",
    },
    action: {
      control: { type: "object" },
      description: "Bottom action section with avatars and button",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// Mock avatars for nominees
const mockNominees = [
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
];

// Mock avatars for comments
const mockCommenters = [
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
];

export const PodcastShowcase: Story = {
  args: {
    topSection: {
      icon: "star",
      label: "Top nominees",
      avatars: mockNominees,
    },
    image: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400&h=400&fit=crop",
      alt: "Podcast Cover",
    },
    comments: {
      items: mockComments,
      displayCount: 2,
      fadedCount: 1,
      totalLabel: "comments",
      totalCount: 42,
    },
    metric: {
      value: 1234,
      label: "votes",
      showProgress: true,
      progressValue: 65,
      progressVariant: "gold",
    },
    action: {
      avatars: mockCommenters,
      avatarVariant: "hexagon",
      avatarSize: "md",
      secondaryLabel: "+42 comments",
      label: "Vote Now",
      url: "/podcasts/nominate",
      variant: "primary",
    },
  },
  parameters: {
    docs: {
      description: {
        story: "Podcast showcase with nominees, comments, votes, and action button.",
      },
    },
  },
};

export const SpeakerShowcase: Story = {
  args: {
    topSection: {
      icon: "users",
      label: "Featured on",
      avatars: mockNominees,
    },
    image: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Speaker Photo",
    },
    comments: {
      items: mockComments,
      displayCount: 2,
      fadedCount: 1,
      totalLabel: "reviews",
      totalCount: 128,
    },
    metric: {
      value: 5670,
      label: "supporters",
      showProgress: true,
      progressValue: 82,
      progressVariant: "purple",
    },
    action: {
      avatars: mockCommenters,
      avatarVariant: "circle",
      avatarSize: "md",
      secondaryLabel: "+128 reviews",
      label: "Support Now",
      url: "/speakers/nominate",
      variant: "primary",
    },
  },
  parameters: {
    docs: {
      description: {
        story: "Speaker showcase with featured podcasts, reviews, and supporters.",
      },
    },
  },
};

export const WithoutTopSection: Story = {
  args: {
    image: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400&h=400&fit=crop",
      alt: "Content Cover",
    },
    comments: {
      items: mockComments,
      displayCount: 2,
      fadedCount: 1,
    },
    metric: {
      value: 890,
      label: "votes",
      showProgress: true,
      progressValue: 45,
      progressVariant: "default",
    },
    action: {
      secondaryLabel: "+32 comments",
      label: "View Details",
      url: "/details",
      variant: "secondary",
    },
  },
  parameters: {
    docs: {
      description: {
        story: "Minimal showcase without top section.",
      },
    },
  },
};

export const WithoutComments: Story = {
  args: {
    topSection: {
      icon: "star",
      label: "Top rated",
      avatars: mockNominees,
    },
    image: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Product Cover",
    },
    metric: {
      value: 2340,
      label: "ratings",
      showProgress: true,
      progressValue: 90,
      progressVariant: "gold",
    },
    action: {
      label: "Rate Now",
      url: "/rate",
      variant: "primary",
    },
  },
  parameters: {
    docs: {
      description: {
        story: "Showcase without comments section.",
      },
    },
  },
};

export const MetricOnly: Story = {
  args: {
    image: {
      src: "https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=400&h=400&fit=crop",
      alt: "Simple Cover",
    },
    metric: {
      value: 456,
      label: "followers",
      showProgress: false,
    },
    action: {
      label: "Follow",
      url: "/follow",
      variant: "primaryDark",
    },
  },
  parameters: {
    docs: {
      description: {
        story: "Minimal showcase with only metrics and action.",
      },
    },
  },
};

export const CustomStyling: Story = {
  args: {
    containerClassName: "bg-gradient-to-r from-purple-900/20 to-blue-900/20",
    topSection: {
      icon: "trending",
      label: "Trending now",
      avatars: mockNominees,
    },
    image: {
      src: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=400&h=400&fit=crop",
      alt: "Trending Content",
    },
    metric: {
      value: 9999,
      label: "views",
      showProgress: true,
      progressValue: 100,
      progressVariant: "purple",
      progressTrackColor: "bg-purple-900/30",
    },
    action: {
      avatars: mockCommenters,
      avatarVariant: "rounded",
      secondaryLabel: "+999 engaged",
      label: "Join Now",
      url: "/join",
      variant: "primary",
    },
  },
  parameters: {
    docs: {
      description: {
        story: "Showcase with custom styling and gradient background.",
      },
    },
  },
};

