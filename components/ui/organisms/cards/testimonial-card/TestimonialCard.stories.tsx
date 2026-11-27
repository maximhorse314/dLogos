import type { Meta, StoryObj } from "@storybook/nextjs";
import { TestimonialCard } from "./TestimonialCard";

const meta = {
  title: "Organisms/Cards/TestimonialCard",
  component: TestimonialCard,
  parameters: {
    layout: "padded",
  },
  tags: ["autodocs"],
  argTypes: {
    avatar: {
      control: "text",
      description: "URL to the avatar image",
    },
    name: {
      control: "text",
      description: "Name of the person giving the testimonial",
    },
    title: {
      control: "text",
      description: "Title or podcast name",
    },
    quote: {
      control: "text",
      description: "Testimonial quote",
    },
    className: {
      control: "text",
      description: "Additional CSS classes",
    },
  },
} satisfies Meta<typeof TestimonialCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    avatar: "https://randomuser.me/api/portraits/men/32.jpg",
    name: "MARCUS WILLIAM",
    title: "The Startup Chronicles",
    quote: "dLogos completely changed how I think about audience engagement. My fans aren't just listeners anymore - they're co-creators.",
  },
};

export const LongQuote: Story = {
  args: {
    avatar: "https://randomuser.me/api/portraits/women/44.jpg",
    name: "SARAH CHEN",
    title: "Culture Conversations Pod",
    quote: "Every nomination creates a ripple effect. Fans share, debate, rally - before the episode even exists. It's transformed our entire production process and community dynamics.",
  },
};

export const ShortQuote: Story = {
  args: {
    avatar: "https://randomuser.me/api/portraits/men/55.jpg",
    name: "DAVID PARK",
    title: "The Creative Economy",
    quote: "dLogos gives my audience a voice in shaping the show. Game changer.",
  },
};

export const CustomClassName: Story = {
  args: {
    avatar: "https://randomuser.me/api/portraits/women/67.jpg",
    name: "ALEX JOHNSON",
    title: "Tech Talks Daily",
    quote: "The best tool for podcast growth I've ever used. My community is more engaged than ever.",
    className: "max-w-md",
  },
};
  
export const ThreeCards: Story = {
  args: {
    avatar: "https://randomuser.me/api/portraits/men/32.jpg",
    name: "MARCUS WILLIAM",
    title: "The Startup Chronicles",
    quote: "dLogos completely changed how I think about audience engagement. My fans aren't just listeners anymore - they're co-creators.",
  },
  render: () => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-7xl">
      <TestimonialCard
        avatar="https://randomuser.me/api/portraits/men/32.jpg"
        name="MARCUS WILLIAM"
        title="The Startup Chronicles"
        quote="dLogos completely changed how I think about audience engagement. My fans aren't just listeners anymore - they're co-creators."
      />
      <TestimonialCard
        avatar="https://randomuser.me/api/portraits/men/55.jpg"
        name="DAVID PARK"
        title="The Creative Economy"
        quote="Every nomination creates a ripple effect. Fans share, debate, rally - before the episode even exists."
      />
      <TestimonialCard
        avatar="https://randomuser.me/api/portraits/women/44.jpg"
        name="SARAH CHEN"
        title="Culture Conversations Pod"
        quote="The best tool for podcast growth I've ever used. My community is more engaged than ever before."
      />
    </div>
  ),
};

