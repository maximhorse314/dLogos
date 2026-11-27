import type { Meta, StoryObj } from "@storybook/nextjs";
import { Input } from "./Input";

const meta: Meta<typeof Input> = {
  title: "Atoms/Input",
  component: Input,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A flexible input component with optional left icon support. Follows atomic design principles and integrates with the Icon component system.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: { type: "select" },
      options: ["default", "capsule"],
      description: "Visual variant of the input",
    },
    leftIcon: {
      control: { type: "select" },
      options: ["search", "check", "star", "plus"],
      description: "Icon variant to display on the left side",
    },
    placeholder: {
      control: { type: "text" },
      description: "Placeholder text",
    },
    disabled: {
      control: { type: "boolean" },
      description: "Disable the input",
    },
    type: {
      control: { type: "select" },
      options: ["text", "email", "password", "number", "tel", "url"],
      description: "Input type",
    },
  },
};

export default meta;
type Story = StoryObj<typeof Input>;

export const Default: Story = {
  args: {
    placeholder: "Enter text...",
  },
};

export const WithSearchIcon: Story = {
  args: {
    leftIcon: "search",
    placeholder: "Search...",
  },
};

export const WithCheckIcon: Story = {
  args: {
    leftIcon: "check",
    placeholder: "Enter value...",
  },
};

export const WithStarIcon: Story = {
  args: {
    leftIcon: "star",
    placeholder: "Rate this...",
  },
};

export const Disabled: Story = {
  args: {
    placeholder: "Disabled input",
    disabled: true,
  },
};

export const DisabledWithIcon: Story = {
  args: {
    leftIcon: "search",
    placeholder: "Disabled search",
    disabled: true,
  },
};

export const Email: Story = {
  args: {
    type: "email",
    placeholder: "Enter your email",
  },
};

export const Password: Story = {
  args: {
    type: "password",
    placeholder: "Enter password",
  },
};

export const CustomStyling: Story = {
  args: {
    leftIcon: "search",
    placeholder: "Custom styled input",
    className: "h-12 text-base border-2 border-yellow-200 focus:border-yellow-500",
    iconClassName: "text-yellow-500",
  },
};

export const LargeInput: Story = {
  args: {
    leftIcon: "search",
    placeholder: "Search speakers...",
    className: "h-12 sm:h-14 text-base sm:text-lg border-2 border-yellow-200 focus:border-yellow-500",
  },
};

export const CapsuleVariant: Story = {
  args: {
    variant: "capsule",
    placeholder: "SEARCH",
  },
};

export const CapsuleWithSearchIcon: Story = {
  args: {
    variant: "capsule",
    leftIcon: "search",
    placeholder: "SEARCH",
  },
};

export const CapsuleDisabled: Story = {
  args: {
    variant: "capsule",
    leftIcon: "search",
    placeholder: "SEARCH",
    disabled: true,
  },
};

export const CapsuleWithDisplayText: Story = {
  args: {
    variant: "capsule",
    leftIcon: "search",
    displayText: "SEARCH",
    placeholder: "",
  },
};

export const CapsuleWithDisplayTextAndValue: Story = {
  args: {
    variant: "capsule",
    leftIcon: "search",
    displayText: "SEARCH",
    placeholder: "",
    value: "test",
  },
};

