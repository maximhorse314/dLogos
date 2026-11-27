import type { Meta, StoryObj } from "@storybook/nextjs";
import { SpeakerCardBasic } from "./SpeakerCardBasic";

const meta: Meta<typeof SpeakerCardBasic> = {
  title: "Organisms/Cards/SpeakerCard/Basic",
  component: SpeakerCardBasic,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A basic speaker card variant with just image, name, and caption. Uses atomic components (Avatar and Text) for a clean, minimal design.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    name: {
      control: "text",
      description: "Speaker name",
    },
    caption: {
      control: "text",
      description: "Caption text (e.g., profession, title)",
    },
    imageSrc: {
      control: "text",
      description: "Image source URL",
    },
    imageAlt: {
      control: "text",
      description: "Image alt text",
    },
    avatarSize: {
      control: "select",
      options: ["xs", "sm", "md", "lg", "xl"],
      description: "Avatar size",
    },
    onClick: {
      action: "clicked",
      description: "Click handler",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    name: "Slavoj Zizek",
    caption: "Slovenian philosopher",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Slavoj Zizek",
    avatarSize: "xl",
  },
};

export const WithoutCaption: Story = {
  args: {
    name: "Sam Altman",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Sam Altman",
    avatarSize: "xl",
  },
};

export const SmallAvatar: Story = {
  args: {
    name: "Elon Musk",
    caption: "CEO of Tesla and SpaceX",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Elon Musk",
    avatarSize: "sm",
  },
};

export const MediumAvatar: Story = {
  args: {
    name: "Tim Cook",
    caption: "CEO of Apple",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Tim Cook",
    avatarSize: "md",
  },
};

export const LargeAvatar: Story = {
  args: {
    name: "Satya Nadella",
    caption: "CEO of Microsoft",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Satya Nadella",
    avatarSize: "lg",
  },
};

export const ExtraLargeAvatar: Story = {
  args: {
    name: "Jensen Huang",
    caption: "CEO of NVIDIA",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Jensen Huang",
    avatarSize: "xl",
  },
};

export const Clickable: Story = {
  args: {
    name: "Mark Cuban",
    caption: "Entrepreneur and investor",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Mark Cuban",
    avatarSize: "xl",
    onClick: () => {
      console.log("Card clicked");
    },
  },
};

export const LongName: Story = {
  args: {
    name: "Dr. Jane Elizabeth Smith",
    caption: "Professor of Philosophy",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Dr. Jane Elizabeth Smith",
    avatarSize: "xl",
  },
};

export const LongCaption: Story = {
  args: {
    name: "Richard Feynman",
    caption: "Theoretical physicist, Nobel Prize winner, and educator",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Richard Feynman",
    avatarSize: "xl",
  },
};

export const DarkBackground: Story = {
  args: {
    name: "Slavoj Zizek",
    caption: "Slovenian philosopher",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Slavoj Zizek",
    avatarSize: "xl",
    className: "bg-purple-900 p-8 rounded-2xl",
  },
};

export const LightBackground: Story = {
  args: {
    name: "Slavoj Zizek",
    caption: "Slovenian philosopher",
    imageSrc: "/faces/drake.PNG",
    imageAlt: "Slavoj Zizek",
    avatarSize: "xl",
    className: "bg-white p-8 rounded-2xl shadow-lg",
  },
};

