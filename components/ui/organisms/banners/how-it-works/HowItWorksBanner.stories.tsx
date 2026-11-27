import type { Meta, StoryObj } from "@storybook/nextjs";
import { HowItWorksBanner } from "./HowItWorksBanner";
import { VoteBannerContent } from "./variants/VoteBannerContent";
import { ShareBannerContent } from "./variants/ShareBannerContent";
import { ShapeBannerContent } from "./variants/ShapeBannerContent";
import {
  voteBannerContent,
  voteBannerText,
  shapeBannerContent,
  shapeBannerText,
  shareBannerContent,
  shareBannerText,
} from "@/data/mockBannerData";
import Image from "next/image";

const meta: Meta<typeof HowItWorksBanner> = {
  title: "Organisms/Banners/HowItWorksBanner",
  component: HowItWorksBanner,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "A flexible banner component for 'How It Works' sections. Accepts any content as children for maximum flexibility. Features consistent left-side content (label, title, description) with customizable right-side content.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    label: {
      control: "text",
      description: "Uppercase label text (e.g., 'VOTE', 'SHARE', 'SHAPE')",
    },
    title: {
      control: "text",
      description: "Main banner title",
    },
    description: {
      control: "text",
      description: "Optional description text",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Vote: Story = {
  args: {
    ...voteBannerText,
    children: <VoteBannerContent {...voteBannerContent} />,
  },
  parameters: {
    docs: {
      description: {
        story: "Vote banner variant with SpeakerCard showing live nomination details.",
      },
    },
  },
};

export const Shape: Story = {
  args: {
    ...shapeBannerText,
    children: <ShapeBannerContent {...shapeBannerContent} />,
  },
  parameters: {
    docs: {
      description: {
        story: "Shape banner variant with featured question card showing community engagement.",
      },
    },
  },
};

export const Share: Story = {
  args: {
    ...shareBannerText,
    children: <ShareBannerContent {...shareBannerContent} />,
  },
  parameters: {
    docs: {
      description: {
        story: "Share banner variant with user profile card showing achievements and stats.",
      },
    },
  },
};

export const WithCustomImage: Story = {
  args: {
    label: "CUSTOM",
    title: "Create your own banner",
    description: "Use any component as children for maximum flexibility",
    children: (
      <div className="relative w-full max-w-md h-64 rounded-xl overflow-hidden">
        <Image
          src="https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400&h=300&fit=crop"
          alt="Custom content"
          fill
          className="object-cover"
        />
      </div>
    ),
  },
  parameters: {
    docs: {
      description: {
        story: "Example of using custom content (image) instead of predefined content components.",
      },
    },
  },
};

export const WithCustomContent: Story = {
  args: {
    label: "STATS",
    title: "See your impact",
    description: "Track your contributions to the community",
    children: (
      <div className="grid grid-cols-2 gap-4 p-6 bg-dld-white/10 backdrop-blur-sm rounded-2xl border border-dld-white/50">
        {[
          { value: "847", label: "Votes" },
          { value: "92%", label: "Success Rate" },
          { value: "12K", label: "Engagement" },
          { value: "430", label: "Supporters" },
        ].map((stat, idx) => (
          <div key={idx} className="text-center">
            <div className="text-3xl font-bold text-dld-white mb-1">{stat.value}</div>
            <div className="text-sm text-dld-white/70">{stat.label}</div>
          </div>
        ))}
      </div>
    ),
  },
  parameters: {
    docs: {
      description: {
        story: "Example of using completely custom content (stats grid) for unique use cases.",
      },
    },
  },
};

export const NoRightContent: Story = {
  args: {
    label: "SIMPLE",
    title: "Sometimes less is more",
    description: "Banner with just left content, no right-side component",
  },
  parameters: {
    docs: {
      description: {
        story: "Banner with only left-side content, no children provided.",
      },
    },
  },
};

