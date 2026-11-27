import type { Meta, StoryObj } from "@storybook/nextjs";
import { PodcasterCardBasic } from "./PodcasterCardBasic";

const meta: Meta<typeof PodcasterCardBasic> = {
  title: "Organisms/Cards/PodcasterCard/Basic",
  component: PodcasterCardBasic,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A basic podcaster card variant with image, title, and caption. Features a hover effect and optional click handler. Similar to SpeakerCardBasic but for podcasts.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    title: {
      control: "text",
      description: "Podcast title",
    },
    caption: {
      control: "text",
      description: "Caption text (e.g., category, description)",
    },
    image: {
      control: "object",
      description: "Image configuration with src and alt",
    },
    onClick: {
      action: "clicked",
      description: "Click handler",
    },
    enableHover: {
      control: "boolean",
      description: "Enable hover effect",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: "The Diary Of A CEO",
    caption: "Business / Personal Development",
    image: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400",
      alt: "The Diary Of A CEO",
    },
  },
};

export const WithoutCaption: Story = {
  args: {
    title: "The Joe Rogan Experience",
    image: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400",
      alt: "The Joe Rogan Experience",
    },
  },
};

export const WithCategory: Story = {
  args: {
    title: "Lex Fridman Podcast",
    caption: "Technology / Science",
    image: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400",
      alt: "Lex Fridman Podcast",
    },
  },
};

export const Clickable: Story = {
  args: {
    title: "The Tim Ferriss Show",
    caption: "Business / Self-Improvement",
    image: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400",
      alt: "The Tim Ferriss Show",
    },
    onClick: () => {
      console.log("Card clicked");
    },
  },
};

export const WithoutHover: Story = {
  args: {
    title: "The Daily",
    caption: "News",
    image: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400",
      alt: "The Daily",
    },
    enableHover: false,
  },
};

export const LongTitle: Story = {
  args: {
    title: "The Very Long Podcast Name That Might Wrap",
    caption: "Entertainment",
    image: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400",
      alt: "The Very Long Podcast Name",
    },
  },
};

export const LongCaption: Story = {
  args: {
    title: "Tech Talk",
    caption: "Technology / Science / Innovation / Future",
    image: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400",
      alt: "Tech Talk",
    },
  },
};

export const DarkBackground: Story = {
  args: {
    title: "The Diary Of A CEO",
    caption: "Business / Personal Development",
    image: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400",
      alt: "The Diary Of A CEO",
    },
    className: "bg-purple-900",
  },
};

export const LightBackground: Story = {
  args: {
    title: "The Daily",
    caption: "News",
    image: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400",
      alt: "The Daily",
    },
    className: "bg-white",
  },
};

