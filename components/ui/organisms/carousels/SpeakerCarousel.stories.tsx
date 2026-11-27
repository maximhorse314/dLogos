import type { Meta, StoryObj } from "@storybook/nextjs";
import { SpeakerCarousel } from "./SpeakerCarousel";
import { trendingSpeakers } from "@/data/mockCarouselSpeakers";

const meta: Meta<typeof SpeakerCarousel> = {
  title: "Organisms/Carousels/SpeakerCarousel",
  component: SpeakerCarousel,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: "A versatile carousel for displaying speaker cards. Supports multiple variants (trending, standard, featured, minimal) with customizable badges, progress bars, and actions. Perfect for hero sections, feature showcases, and speaker highlights.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["trending", "standard", "featured", "minimal"],
      description: "Preset variant configuration",
    },
    speakers: {
      control: "object",
      description: "Array of speaker data to display",
    },
    autoPlayInterval: {
      control: "number",
      description: "Auto-play interval in milliseconds",
    },
    showDots: {
      control: "boolean",
      description: "Show dot indicators",
    },
    showArrows: {
      control: "boolean",
      description: "Show navigation arrows",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Trending: Story = {
  args: {
    speakers: trendingSpeakers,
    variant: "trending",
    autoPlayInterval: 5000,
    showDots: true,
    showArrows: false,
  },
  parameters: {
    docs: {
      description: {
        story: "Trending variant with badges, progress bars, and vote buttons. Used in landing page hero.",
      },
    },
  },
};

export const Standard: Story = {
  args: {
    speakers: trendingSpeakers,
    variant: "standard",
    autoPlayInterval: 5000,
    showDots: true,
    showArrows: false,
  },
  parameters: {
    docs: {
      description: {
        story: "Standard variant with fan avatars and simpler styling. Used in podcasters page hero.",
      },
    },
  },
};

export const Featured: Story = {
  args: {
    speakers: trendingSpeakers,
    variant: "featured",
    autoPlayInterval: 5000,
    showDots: true,
    showArrows: false,
  },
  parameters: {
    docs: {
      description: {
        story: "Featured variant with view profile action. Good for speaker showcases.",
      },
    },
  },
};

export const Minimal: Story = {
  args: {
    speakers: trendingSpeakers,
    variant: "minimal",
    autoPlayInterval: 5000,
    showDots: true,
    showArrows: false,
  },
  parameters: {
    docs: {
      description: {
        story: "Minimal variant with no extras. Clean and simple speaker display.",
      },
    },
  },
};

export const WithArrows: Story = {
  args: {
    speakers: trendingSpeakers,
    variant: "trending",
    autoPlayInterval: 5000,
    showDots: true,
    showArrows: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Carousel with navigation arrows for manual control.",
      },
    },
  },
};

export const FastAutoPlay: Story = {
  args: {
    speakers: trendingSpeakers,
    variant: "trending",
    autoPlayInterval: 2000,
    showDots: true,
    showArrows: false,
  },
  parameters: {
    docs: {
      description: {
        story: "Fast auto-play interval (2 seconds) for quick browsing.",
      },
    },
  },
};

export const CustomConfig: Story = {
  args: {
    speakers: trendingSpeakers,
    variant: "trending",
    cardConfig: {
      showBadge: true,
      badgeLabel: "Hot",
      badgeIcon: "fire",
      showProgress: true,
      showAction: true,
      actionLabel: "LEARN MORE",
      actionUrl: "/speakers",
      actionVariant: "primary",
      avatarLabel: (count) => `${count} followers`,
    },
    autoPlayInterval: 5000,
    showDots: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Custom configuration overriding variant defaults. Shows flexibility of the component.",
      },
    },
  },
};

