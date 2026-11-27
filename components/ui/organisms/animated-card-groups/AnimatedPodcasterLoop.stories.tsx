import type { Meta, StoryObj } from "@storybook/nextjs";
import AnimatedPodcasterLoop from "./AnimatedPodcasterLoop";
import type { PodcasterData } from "@/types/podcaster";
import { 
  defaultAnimationConfig, 
  fastAnimationConfig, 
  slowAnimationConfig, 
  subtleAnimationConfig, 
  dramaticAnimationConfig 
} from "./constants/animations";

const meta: Meta<typeof AnimatedPodcasterLoop> = {
  title: "Organisms/AnimatedCardGroups/AnimatedPodcasterLoop",
  component: AnimatedPodcasterLoop,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component: "An animated horizontal loop of podcaster cards with grayscale hover effects. Cards automatically scroll in a seamless loop and transition from grayscale to color on hover.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    animationConfig: {
      control: { type: "select" },
      options: ["default", "fast", "slow", "subtle", "dramatic"],
      mapping: {
        default: defaultAnimationConfig,
        fast: fastAnimationConfig,
        slow: slowAnimationConfig,
        subtle: subtleAnimationConfig,
        dramatic: dramaticAnimationConfig,
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// Mock podcaster data
const mockPodcasters: PodcasterData[] = [
  {
    id: "1",
    title: "Tech Talks Daily",
    imageUrl: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=600&h=600&fit=crop",
    nomineesCount: 234,
    imageAlt: "Tech Talks Daily Podcast",
  },
  {
    id: "2",
    title: "Business Insights",
    imageUrl: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=600&h=600&fit=crop",
    nomineesCount: 189,
    imageAlt: "Business Insights Podcast",
  },
  {
    id: "3",
    title: "Innovation Hour",
    imageUrl: "https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=600&h=600&fit=crop",
    nomineesCount: 156,
    imageAlt: "Innovation Hour Podcast",
  },
  {
    id: "4",
    title: "Data Driven",
    imageUrl: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=600&h=600&fit=crop",
    nomineesCount: 143,
    imageAlt: "Data Driven Podcast",
  },
  {
    id: "5",
    title: "Founders Talk",
    imageUrl: "https://images.unsplash.com/photo-1589903308904-1010c2294adc?w=600&h=600&fit=crop",
    nomineesCount: 128,
    imageAlt: "Founders Talk Podcast",
  },
  {
    id: "6",
    title: "Creative Minds",
    imageUrl: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=600&h=600&fit=crop",
    nomineesCount: 167,
    imageAlt: "Creative Minds Podcast",
  },
];

export const Default: Story = {
  args: {
    podcasters: mockPodcasters,
  },
};

export const FastAnimation: Story = {
  args: {
    podcasters: mockPodcasters,
    animationConfig: fastAnimationConfig,
  },
  parameters: {
    docs: {
      description: {
        story: "A faster scrolling animation for more dynamic presentations.",
      },
    },
  },
};

export const SlowAnimation: Story = {
  args: {
    podcasters: mockPodcasters,
    animationConfig: slowAnimationConfig,
  },
  parameters: {
    docs: {
      description: {
        story: "A slower, more relaxed scrolling animation.",
      },
    },
  },
};

export const SubtleAnimation: Story = {
  args: {
    podcasters: mockPodcasters,
    animationConfig: subtleAnimationConfig,
  },
  parameters: {
    docs: {
      description: {
        story: "Subtle animations for a more professional, understated look.",
      },
    },
  },
};

export const DramaticAnimation: Story = {
  args: {
    podcasters: mockPodcasters,
    animationConfig: dramaticAnimationConfig,
  },
  parameters: {
    docs: {
      description: {
        story: "Dramatic entry animations and hover effects for maximum impact.",
      },
    },
  },
};

export const CustomStyling: Story = {
  args: {
    podcasters: mockPodcasters,
    mainContainerClass: "overflow-hidden relative py-8 bg-gradient-to-r from-indigo-900/20 to-purple-900/20 rounded-xl",
    animationContainerClass: "flex animate-scroll gap-6",
    cardContainerClass: "flex-shrink-0 px-3",
  },
  parameters: {
    docs: {
      description: {
        story: "Example with custom styling classes for the container and cards.",
      },
    },
  },
};

export const ManyPodcasters: Story = {
  args: {
    podcasters: [
      ...mockPodcasters,
      ...mockPodcasters.map((p, i) => ({ 
        ...p, 
        id: `${p.id}-${i}`,
        title: `${p.title} ${i + 1}`, 
        nomineesCount: p.nomineesCount + i * 10 
      })),
    ],
  },
  parameters: {
    docs: {
      description: {
        story: "Example with many podcasters to demonstrate the seamless looping behavior with triple duplication.",
      },
    },
  },
};

export const FewPodcasters: Story = {
  args: {
    podcasters: mockPodcasters.slice(0, 3),
  },
  parameters: {
    docs: {
      description: {
        story: "Example with fewer podcasters - still maintains seamless loop with triple duplication.",
      },
    },
  },
};

export const SinglePodcaster: Story = {
  args: {
    podcasters: [mockPodcasters[0]],
  },
  parameters: {
    docs: {
      description: {
        story: "Example with a single podcaster repeated across the loop.",
      },
    },
  },
};

