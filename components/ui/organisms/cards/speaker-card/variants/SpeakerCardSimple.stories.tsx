import type { Meta, StoryObj } from "@storybook/nextjs";
import { SpeakerCardSimple } from "./SpeakerCardSimple";

const meta: Meta<typeof SpeakerCardSimple> = {
  title: "Organisms/Cards/SpeakerCard/Simple",
  component: SpeakerCardSimple,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: "Speaker card with simple design - just the middle section with speaker and podcast images.",
      },
    },
  },
};

export default meta;

type Story = StoryObj<typeof SpeakerCardSimple>;

export const Default: Story = {
  args: {
    primaryImage: {
      src: "/faces/drake.PNG",
      alt: "Sam Altman",
    },
    secondaryTitle: "The Daily",
    secondaryImage: {
      src: "/podcasts/pod_force_one.webp",
      alt: "The Daily",
    },
    className: "p-8",
  },
};

