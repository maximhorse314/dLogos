import type { Meta, StoryObj } from "@storybook/nextjs";
import { FanCard } from "./FanCard";

const meta: Meta<typeof FanCard> = {
  title: "Organisms/Cards/FanCard",
  component: FanCard,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: "A card component for displaying fan/user profiles with stats, badges, and latest achievements. Used to showcase community members and their contributions.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    username: {
      control: "text",
      description: "User's username (without @ symbol)",
    },
    title: {
      control: "text",
      description: "User's title or role",
    },
    since: {
      control: "text",
      description: "Year user joined",
    },
    avatar: {
      control: "text",
      description: "URL to user's avatar image",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    username: "culturecurator",
    title: "Dialogue Champion",
    since: "2025",
    avatar: {
      src: "/faces/random.jpg",
      alt: "culturecurator",
    },
    stats: {
      medals: "847",
      rating: "92%",
      views: "12K",
    },
    badges: [
      "Tastemaker Elite",
      "100+ Successful",
      "Early Adopter",
      "Viral Nominator",
    ],
    latestSuccess: {
      title: "Melinda Gates appeared on Call Her Daddy!",
      timeAgo: "2 days ago",
    },
  },
};

export const HighPerformer: Story = {
  args: {
    username: "podcastpro",
    title: "Nomination Master",
    since: "2024",
    avatar: {
      src: "/faces/fans1.png",
      alt: "podcastpro",
    },
    stats: {
      medals: "1.2K",
      rating: "98%",
      views: "45K",
    },
    badges: [
      "Top Contributor",
      "500+ Nominations",
      "Influencer",
      "Community Leader",
      "Early Bird",
    ],
    latestSuccess: {
      title: "Naval Ravikant joined Tim Ferriss Show!",
      timeAgo: "1 week ago",
    },
  },
  parameters: {
    docs: {
      description: {
        story: "High-performing user with impressive stats and multiple badges.",
      },
    },
  },
};

export const NewUser: Story = {
  args: {
    username: "newbie_fan",
    title: "Rising Star",
    since: "2025",
    avatar: {
      src: "/faces/fans2.png",
      alt: "newbie_fan",
    },
    stats: {
      medals: "12",
      rating: "85%",
      views: "234",
    },
    badges: [
      "New Member",
      "First Vote",
    ],
    latestSuccess: {
      title: "First successful nomination!",
      timeAgo: "yesterday",
    },
  },
  parameters: {
    docs: {
      description: {
        story: "New user with modest stats, showing the card works well for all experience levels.",
      },
    },
  },
};

export const SuperFan: Story = {
  args: {
    username: "megafan2024",
    title: "Community Legend",
    since: "2023",
    avatar: {
      src: "/faces/fans3.png",
      alt: "megafan2024",
    },
    stats: {
      medals: "3.5K",
      rating: "99%",
      views: "127K",
    },
    badges: [
      "Hall of Fame",
      "1000+ Nominations",
      "Verified Influencer",
      "Platinum Status",
      "Ambassador",
      "Trendsetter",
    ],
    latestSuccess: {
      title: "Sam Altman joined Lex Fridman Podcast!",
      timeAgo: "3 hours ago",
    },
  },
  parameters: {
    docs: {
      description: {
        story: "Power user with exceptional stats and many badges. Shows badge wrapping behavior.",
      },
    },
  },
};

export const MinimalBadges: Story = {
  args: {
    username: "simplefan",
    title: "Podcast Enthusiast",
    since: "2025",
    avatar: {
      src: "/faces/fans4.png",
      alt: "simplefan",
    },
    stats: {
      medals: "156",
      rating: "88%",
      views: "2.1K",
    },
    badges: [
      "Active Voter",
    ],
    latestSuccess: {
      title: "Jordan Peterson on Joe Rogan!",
      timeAgo: "5 days ago",
    },
  },
  parameters: {
    docs: {
      description: {
        story: "User with minimal badges, showing the card handles single badges well.",
      },
    },
  },
};

export const LongSuccessTitle: Story = {
  args: {
    username: "nomination_king",
    title: "Master Curator",
    since: "2024",
    avatar: {
      src: "/faces/fans5.png",
      alt: "nomination_king",
    },
    stats: {
      medals: "624",
      rating: "94%",
      views: "18K",
    },
    badges: [
      "Expert Nominator",
      "Top 100",
      "Verified",
    ],
    latestSuccess: {
      title: "Successfully nominated and got Elon Musk to appear on Lex Fridman Podcast discussing AI safety and the future of humanity!",
      timeAgo: "2 weeks ago",
    },
  },
  parameters: {
    docs: {
      description: {
        story: "Card with very long success title to test text wrapping and layout.",
      },
    },
  },
};

