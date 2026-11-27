import type { Meta, StoryObj } from "@storybook/nextjs";
import { Hero } from "./Hero";
import { SpeakerCarousel } from "@/components/ui/organisms/carousels/SpeakerCarousel";
import { trendingSpeakers } from "@/data/mockCarouselSpeakers";
import Image from "next/image";

const meta: Meta<typeof Hero> = {
  title: "Organisms/Hero/Hero",
  component: Hero,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "A generic hero section that accepts any content as children. Perfect for landing pages with carousels, images, videos, forms, or custom components. Supports multiple layout variants and responsive design.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    title: {
      control: "text",
      description: "Hero title (can be string or React node)",
    },
    subtitle: {
      control: "text",
      description: "Optional subtitle text",
    },
    layout: {
      control: "select",
      options: ["standard", "compact", "wide", "centered"],
      description: "Layout variant",
    },
    contentAlign: {
      control: "select",
      options: ["left", "center"],
      description: "Content alignment",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const WithTrendingCarousel: Story = {
  args: {
    title: "Shape the episodes that shape the future",
    actions: {
      primary: { label: "VOTE FOR A GUEST", url: "/podcasts/nominate" },
      secondary: { label: "FOR PODCASTERS", url: "/podcasters" }
    },
    children: <SpeakerCarousel speakers={trendingSpeakers} variant="trending" autoPlayInterval={3000} showDots />,
  },
  parameters: {
    docs: {
      description: {
        story: "Hero with trending speaker carousel. Used in landing page.",
      },
    },
  },
};

export const WithStandardCarousel: Story = {
  args: {
    title: "Solve distribution before recording",
    subtitle: "Grow your show by letting fans vote on future guests—conducting their energy into repeatable campaigns that put your show at the center of zeitgeist moments and drive reach, engagement and momentum",
    children: <SpeakerCarousel speakers={trendingSpeakers} variant="standard" autoPlayInterval={3000} showDots />,
  },
  parameters: {
    docs: {
      description: {
        story: "Hero with standard speaker carousel and subtitle. Used in podcasters page.",
      },
    },
  },
};

export const WithImage: Story = {
  args: {
    title: "Meet Our Community",
    subtitle: "Join thousands of podcast fans shaping the future of conversations",
    actions: {
      primary: { label: "JOIN NOW", url: "/signup" }
    },
    children: (
      <div className="relative w-full max-w-md h-[400px]">
        <Image 
          src="https://images.unsplash.com/photo-1511632765486-a01980e01a18?w=500&h=500&fit=crop" 
          alt="Community" 
          fill
          className="rounded-2xl shadow-2xl object-cover"
        />
      </div>
    ),
  },
  parameters: {
    docs: {
      description: {
        story: "Hero with image instead of carousel. Great for community showcases.",
      },
    },
  },
};

export const WithVideo: Story = {
  args: {
    title: "See How It Works",
    subtitle: "Watch a quick demo of our platform",
    actions: {
      primary: { label: "GET STARTED", url: "/start" }
    },
    children: (
      <div className="relative w-full max-w-md aspect-video bg-gradient-to-br from-purple-500 to-blue-500 rounded-2xl flex items-center justify-center">
        <span className="text-white text-lg">Video Placeholder</span>
      </div>
    ),
  },
  parameters: {
    docs: {
      description: {
        story: "Hero with video content. Perfect for product demos.",
      },
    },
  },
};

export const WithStatsGrid: Story = {
  args: {
    title: "Trusted by Millions",
    subtitle: "Join the conversation that's shaping the future",
    actions: {
      primary: { label: "JOIN NOW", url: "/signup" }
    },
    children: (
      <div className="grid grid-cols-2 gap-6 max-w-md">
        {[
          { value: "100K+", label: "Users" },
          { value: "500+", label: "Podcasts" },
          { value: "1M+", label: "Votes" },
          { value: "50K+", label: "Comments" }
        ].map((stat, idx) => (
          <div key={idx} className="bg-dld-white/10 backdrop-blur-sm rounded-xl p-6 text-center">
            <div className="text-3xl font-bold text-dld-white mb-2">{stat.value}</div>
            <div className="text-sm text-dld-white/70">{stat.label}</div>
          </div>
        ))}
      </div>
    ),
  },
  parameters: {
    docs: {
      description: {
        story: "Hero with stats grid. Great for showing platform metrics.",
      },
    },
  },
};

export const CenteredNoContent: Story = {
  args: {
    title: "Coming Soon",
    subtitle: "Something amazing is on the way. Be the first to know.",
    layout: "centered",
    contentAlign: "center",
    actions: {
      primary: { label: "NOTIFY ME", url: "/notify" }
    },
  },
  parameters: {
    docs: {
      description: {
        story: "Centered hero with no children. Perfect for coming soon pages.",
      },
    },
  },
};

export const MinimalWithAction: Story = {
  args: {
    title: "Ready to get started?",
    actions: {
      primary: { label: "START FREE TRIAL", url: "/trial" },
      secondary: { label: "LEARN MORE", url: "/about" }
    },
  },
  parameters: {
    docs: {
      description: {
        story: "Minimal hero with just title and actions. Clean and simple.",
      },
    },
  },
};

export const WithFeaturedCarousel: Story = {
  args: {
    title: "Featured Speakers",
    subtitle: "Discover the voices that matter",
    children: <SpeakerCarousel speakers={trendingSpeakers} variant="featured" autoPlayInterval={4000} showDots showArrows />,
  },
  parameters: {
    docs: {
      description: {
        story: "Hero with featured carousel variant and navigation arrows.",
      },
    },
  },
};
