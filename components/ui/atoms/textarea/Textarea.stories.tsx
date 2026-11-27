import type { Meta, StoryObj } from "@storybook/nextjs";
import { Textarea } from "./Textarea";

const meta: Meta<typeof Textarea> = {
  title: "Atoms/Textarea",
  component: Textarea,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A flexible textarea component following atomic design principles. Supports variants and custom styling.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: { type: "select" },
      options: ["default"],
      description: "Visual variant of the textarea",
    },
    placeholder: {
      control: { type: "text" },
      description: "Placeholder text",
    },
    disabled: {
      control: { type: "boolean" },
      description: "Disable the textarea",
    },
    rows: {
      control: { type: "number" },
      description: "Number of visible text lines",
    },
  },
};

export default meta;
type Story = StoryObj<typeof Textarea>;

export const Default: Story = {
  args: {
    placeholder: "Enter your comment...",
    rows: 4,
  },
};

export const WithValue: Story = {
  args: {
    placeholder: "Enter your comment...",
    defaultValue: "This is a sample comment text that demonstrates how the textarea looks with content.",
    rows: 4,
  },
};

export const Disabled: Story = {
  args: {
    placeholder: "Enter your comment...",
    disabled: true,
    rows: 4,
  },
};

export const CustomHeight: Story = {
  args: {
    placeholder: "Enter your comment...",
    className: "min-h-[150px]",
    rows: 6,
  },
};

export const WithCustomStyling: Story = {
  args: {
    placeholder: "Enter your comment...",
    className: "min-h-[120px] border-2 border-green-200 focus:border-green-500",
    rows: 5,
  },
};

