import type { Meta, StoryObj } from "@storybook/nextjs";
import AnimatedSpeakerLoop from "./AnimatedCardGroups";
import { 
  defaultAnimationConfig, 
  fastAnimationConfig, 
  slowAnimationConfig, 
  subtleAnimationConfig, 
  dramaticAnimationConfig 
} from "./constants/animations";
import { mapSpeakerDataToCardProps } from "@/utils/cardMappers";
import type { SpeakerData } from "@/types/speaker";

const meta: Meta<typeof AnimatedSpeakerLoop> = {
  title: "Organisms/AnimatedCardGroups/AnimatedSpeakerLoop",
  component: AnimatedSpeakerLoop,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component: "An animated horizontal loop of speaker cards with customizable animations. Cards automatically scroll in a seamless loop with hover effects and entry animations.",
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

// Mock speaker data
const mockSpeakers: SpeakerData[] = [
  {
    speakerName: "Alex Thompson",
    speakerDescription: "AI Researcher & Philosopher",
    speakerImageSrc: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
    speakerImageAlt: "Alex Thompson",
    mediaTitle: "Tech Talks Podcast",
    mediaLogoSrc: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400&h=400&fit=crop",
    voteCount: 1234,
    onVoteClick: () => console.log("Voted"),
  },
  {
    speakerName: "Sarah Chen",
    speakerDescription: "CEO of TechCorp",
    speakerImageSrc: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop",
    speakerImageAlt: "Sarah Chen",
    mediaTitle: "Business Insights",
    mediaLogoSrc: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=400&fit=crop",
    voteCount: 5678,
    onVoteClick: () => console.log("Voted"),
  },
  {
    speakerName: "Michael Rodriguez",
    speakerDescription: "Entrepreneur & Investor",
    speakerImageSrc: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&h=400&fit=crop",
    speakerImageAlt: "Michael Rodriguez",
    mediaTitle: "Innovation Hour",
    mediaLogoSrc: "https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=400&h=400&fit=crop",
    voteCount: 9876,
    onVoteClick: () => console.log("Voted"),
  },
  {
    speakerName: "Emily Watson",
    speakerDescription: "Data Scientist",
    speakerImageSrc: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=400&h=400&fit=crop",
    speakerImageAlt: "Emily Watson",
    mediaTitle: "Data Driven",
    mediaLogoSrc: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=400&h=400&fit=crop",
    voteCount: 3456,
    onVoteClick: () => console.log("Voted"),
  },
  {
    speakerName: "David Kim",
    speakerDescription: "Startup Founder",
    speakerImageSrc: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400&h=400&fit=crop",
    speakerImageAlt: "David Kim",
    mediaTitle: "Founders Talk",
    mediaLogoSrc: "https://images.unsplash.com/photo-1589903308904-1010c2294adc?w=400&h=400&fit=crop",
    voteCount: 7890,
    onVoteClick: () => console.log("Voted"),
  },
];

export const Default: Story = {
  args: {
    speakers: mockSpeakers.map((speaker) => mapSpeakerDataToCardProps(speaker, undefined, "/podcasts/nominate")),
  },
};

export const FastAnimation: Story = {
  args: {
    speakers: mockSpeakers.map((speaker) => mapSpeakerDataToCardProps(speaker, undefined, "/podcasts/nominate")),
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
    speakers: mockSpeakers.map((speaker) => mapSpeakerDataToCardProps(speaker, undefined, "/podcasts/nominate")),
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
    speakers: mockSpeakers.map((speaker) => mapSpeakerDataToCardProps(speaker, undefined, "/podcasts/nominate")),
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
    speakers: mockSpeakers.map((speaker) => mapSpeakerDataToCardProps(speaker, undefined, "/podcasts/nominate")),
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
    speakers: mockSpeakers.map((speaker) => mapSpeakerDataToCardProps(speaker, undefined, "/podcasts/nominate")),
    mainContainerClass: "overflow-hidden relative py-8 bg-gradient-to-r from-purple-900/20 to-blue-900/20 rounded-xl",
    animationContainerClass: "flex animate-scroll gap-4",
    cardContainerClass: "flex-shrink-0 w-full sm:w-1/2 md:w-1/3 lg:w-1/4 px-3",
  },
  parameters: {
    docs: {
      description: {
        story: "Example with custom styling classes for the container and cards.",
      },
    },
  },
};

export const ManySpeakers: Story = {
  args: {
    speakers: [
      ...mockSpeakers,
      ...mockSpeakers.map((s, i) => ({ ...s, speakerName: `${s.speakerName} ${i + 1}`, voteCount: s.voteCount + i * 100 })),
    ].map((speaker) => mapSpeakerDataToCardProps(speaker, undefined, "/podcasts/nominate")),
  },
  parameters: {
    docs: {
      description: {
        story: "Example with many speakers to demonstrate the seamless looping behavior.",
      },
    },
  },
};

export const FewSpeakers: Story = {
  args: {
    speakers: mockSpeakers.slice(0, 3).map((speaker) => mapSpeakerDataToCardProps(speaker, undefined, "/podcasts/nominate")),
  },
  parameters: {
    docs: {
      description: {
        story: "Example with fewer speakers - still maintains seamless loop.",
      },
    },
  },
};

