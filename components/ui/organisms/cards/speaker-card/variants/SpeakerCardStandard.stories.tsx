import type { Meta, StoryObj } from "@storybook/nextjs";
import { SpeakerCardStandard } from "./SpeakerCardStandard";

const meta: Meta<typeof SpeakerCardStandard> = {
  title: "Organisms/Cards/SpeakerCard/Standard",
  component: SpeakerCardStandard,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: "Speaker card with standard design - side-by-side images with card layout. Features flexible display modes for votes or fan avatars.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    title: {
      control: "text",
      description: "Name of the speaker",
    },
    subtitle: {
      control: "text",
      description: "Optional subtitle or show association",
    },
    description: {
      control: "text",
      description: "Additional description text",
    },
    primaryImage: {
      control: "object",
      description: "Speaker image configuration",
    },
    secondaryTitle: {
      control: "text",
      description: "Title of the associated podcast/show",
    },
    secondaryImage: {
      control: "object",
      description: "Media logo image configuration",
    },
    metric: {
      control: "object",
      description: "Metric display (votes, etc.)",
    },
    action: {
      control: "object",
      description: "Action button configuration",
    },
    avatarGroup: {
      control: "object",
      description: "Avatar group for fans display",
    },
    className: {
      control: "text",
      description: "Additional CSS classes",
    },
  },
};

export default meta;

type Story = StoryObj<typeof SpeakerCardStandard>;

export const WithVotes: Story = {
  args: {
    title: "Judith Pamela",
    subtitle: "on Wondery Armchair Expert",
    primaryImage: {
      src: "/faces/drake.PNG",
      alt: "Judith Pamela",
    },
    secondaryTitle: "Wondery Armchair Expert",
    secondaryImage: {
      src: "/podcasts/pod_force_one.webp",
      alt: "Wondery Armchair Expert",
    },
    metric: {
      value: 1546,
      label: "VOTES",
      icon: "check",
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primary",
    },
    className: "w-[440px] h-[400px]",
  },
};

export const WithFans: Story = {
  args: {
    title: "Sam Altman",
    subtitle: "on Lex Fridman Podcast",
    primaryImage: {
      src: "/faces/sam_altman.jpg",
      alt: "Sam Altman",
    },
    secondaryTitle: "Lex Fridman Podcast",
    secondaryImage: {
      src: "/podcasts/lex_fridman_podcast.webp",
      alt: "Lex Fridman Podcast",
    },
    avatarGroup: {
      avatars: [
        { src: "/faces/drake.PNG", alt: "Fan 1", name: "Fan 1" },
        { src: "/faces/brene.jpg", alt: "Fan 2", name: "Fan 2" },
        { src: "/faces/obama.jpg", alt: "Fan 3", name: "Fan 3" },
        { src: "/faces/gates.jpg", alt: "Fan 4", name: "Fan 4" },
        { src: "/faces/vitalik.jpg", alt: "Fan 5", name: "Fan 5" },
      ],
      max: 5,
      label: "1470 fans",
    },
    className: "w-[440px] h-[400px]",
  },
};

export const HighVotes: Story = {
  args: {
    title: "Elon Musk",
    subtitle: "on Lex Fridman Podcast",
    primaryImage: {
      src: "/faces/brene.jpg",
      alt: "Elon Musk",
    },
    secondaryTitle: "Lex Fridman",
    secondaryImage: {
      src: "/podcasts/new_heights.jpg",
      alt: "Lex Fridman",
    },
    metric: {
      value: 45000,
      label: "VOTES",
      icon: "check",
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primary",
    },
    className: "w-[440px] h-[400px]",
  },
};

export const NoSubtitle: Story = {
  args: {
    title: "Joe Rogan",
    primaryImage: {
      src: "/faces/drake.PNG",
      alt: "Joe Rogan",
    },
    secondaryTitle: "JRE",
    secondaryImage: {
      src: "/podcasts/bill_maher_the_club.jpg",
      alt: "JRE",
    },
    metric: {
      value: 89000,
      label: "VOTES",
      icon: "check",
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primary",
    },
    className: "w-[440px] h-[400px]",
  },
};

export const CustomStyling: Story = {
  args: {
    title: "Naval Ravikant",
    subtitle: "on The Tim Ferriss Show",
    primaryImage: {
      src: "/faces/john.jpg",
      alt: "Naval Ravikant",
    },
    secondaryTitle: "The Tim Ferriss Show",
    secondaryImage: {
      src: "/podcasts/this_past_weekend.webp",
      alt: "The Tim Ferriss Show",
    },
    metric: {
      value: 3200,
      label: "VOTES",
      icon: "check",
    },
    action: {
      label: "VOTE NOW",
      url: "/podcasts/nominate",
      variant: "primary",
    },
    className: "w-[500px] h-[450px] bg-gradient-to-br from-purple-900/20 to-blue-900/20",
  },
};
