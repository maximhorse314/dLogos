import type { Meta, StoryObj } from "@storybook/nextjs";
import { SpeakerCardTopic } from "./SpeakerCardTopic";

const meta: Meta<typeof SpeakerCardTopic> = {
  title: "Organisms/Cards/SpeakerCard/Topic",
  component: SpeakerCardTopic,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: `
The Topic variant of SpeakerCard is designed to display discussion topics or questions with engagement metrics.

**Features:**
- Uses SpeakerCardSimple for speaker/podcast display
- Displays a caption/question text prominently
- Supports badge with Tag component
- Shows engagement metrics (favorites, comments, votes)
- Supports custom metric rendering via renderMetric prop

**Use Cases:**
- Displaying discussion topics for podcasts
- Showing questions that users can engage with
- Presenting topics with engagement statistics
        `,
      },
    },
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof SpeakerCardTopic>;

export const Default: Story = {
  args: {
    title: "Sam Altman",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Sam Altman",
    },
    secondaryTitle: "Lex Fridman Podcast",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Lex Fridman Podcast",
    },
    caption: "Should AI be regulated like medicine or nuclear power?",
    variant: "topic",
    badge: {
      label: "AI Ethics",
      icon: "trending",
    },
    metrics: {
      favorites: 1443,
      comments: 1443,
      votes: 604,
    },
  },
};

export const WithAllMetrics: Story = {
  args: {
    title: "Elon Musk",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Elon Musk",
    },
    secondaryTitle: "Joe Rogan Experience",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Joe Rogan Experience",
    },
    caption: "What is the future of space exploration and Mars colonization?",
    variant: "topic",
    badge: {
      label: "Space Tech",
      icon: "trending",
    },
    metrics: {
      favorites: 5234,
      comments: 3124,
      votes: 1890,
    },
  },
};

export const WithPartialMetrics: Story = {
  args: {
    title: "Naval Ravikant",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Naval Ravikant",
    },
    secondaryTitle: "The Knowledge Project",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "The Knowledge Project",
    },
    caption: "How do you build wealth and happiness simultaneously?",
    variant: "topic",
    badge: {
      label: "Philosophy",
    },
    metrics: {
      favorites: 2341,
      comments: 1567,
    },
  },
};

export const WithoutBadge: Story = {
  args: {
    title: "Tim Ferriss",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Tim Ferriss",
    },
    secondaryTitle: "The Tim Ferriss Show",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "The Tim Ferriss Show",
    },
    caption: "What are the most effective productivity systems you've discovered?",
    variant: "topic",
    metrics: {
      favorites: 987,
      comments: 654,
      votes: 432,
    },
  },
};

export const WithCustomMetric: Story = {
  args: {
    title: "Sam Harris",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Sam Harris",
    },
    secondaryTitle: "Making Sense",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "Making Sense",
    },
    caption: "How do we navigate the intersection of science, philosophy, and spirituality?",
    variant: "topic",
    badge: {
      label: "Philosophy",
      icon: "trending",
    },
    renderMetric: () => (
      <div className="flex gap-6 justify-center items-center">
        <div className="flex flex-col items-center gap-1">
          <div className="w-8 h-8 rounded-full bg-dld-gold1/20 flex items-center justify-center">
            <span className="text-dld-gold1 text-sm font-bold">42</span>
          </div>
          <span className="text-dld-white text-xs">Insights</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <div className="w-8 h-8 rounded-full bg-dld-gold1/20 flex items-center justify-center">
            <span className="text-dld-gold1 text-sm font-bold">18</span>
          </div>
          <span className="text-dld-white text-xs">Debates</span>
        </div>
      </div>
    ),
  },
};

export const LongCaption: Story = {
  args: {
    title: "Jordan Peterson",
    primaryImage: {
      src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      alt: "Jordan Peterson",
    },
    secondaryTitle: "The Joe Rogan Experience",
    secondaryImage: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
      alt: "The Joe Rogan Experience",
    },
    caption: "What is the relationship between individual responsibility, meaning, and the structure of society in the modern world?",
    variant: "topic",
    badge: {
      label: "Psychology",
      icon: "trending",
    },
    metrics: {
      favorites: 3456,
      comments: 2789,
      votes: 1234,
    },
  },
};

