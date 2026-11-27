import type { Meta, StoryObj } from "@storybook/nextjs";
import { Stepper } from "./Stepper";

const meta: Meta<typeof Stepper> = {
  title: "Molecules/Stepper",
  component: Stepper,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A stepper component that displays a sequence of steps with numbered circles and labels. Shows the current active step, completed steps, and upcoming steps. Used for multi-step processes like forms, wizards, or workflows.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    steps: {
      control: "object",
      description: "Array of step objects with number and label",
    },
    currentStep: {
      control: "number",
      description: "Current active step number (1-indexed)",
    },
    size: {
      control: "select",
      options: ["sm", "md", "lg"],
      description: "Size variant of the stepper",
    },
    className: {
      control: "text",
      description: "Additional CSS classes",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

const defaultSteps = [
  { number: 1, label: "VOTE" },
  { number: 2, label: "COMMENT" },
  { number: 3, label: "SHARE" },
];

export const Default: Story = {
  args: {
    steps: defaultSteps,
    currentStep: 1,
    size: "md",
  },
};

export const Step2Active: Story = {
  args: {
    steps: defaultSteps,
    currentStep: 2,
    size: "md",
  },
};

export const Step3Active: Story = {
  args: {
    steps: defaultSteps,
    currentStep: 3,
    size: "md",
  },
};

export const AllCompleted: Story = {
  args: {
    steps: defaultSteps,
    currentStep: 4, // Beyond last step
    size: "md",
  },
};

export const Small: Story = {
  args: {
    steps: defaultSteps,
    currentStep: 1,
    size: "sm",
  },
};

export const Large: Story = {
  args: {
    steps: defaultSteps,
    currentStep: 2,
    size: "lg",
  },
};

export const CustomSteps: Story = {
  args: {
    steps: [
      { number: 1, label: "SIGN" },
      { number: 2, label: "COMMENT" },
      { number: 3, label: "SHARE" },
    ],
    currentStep: 2,
    size: "md",
  },
};

export const FourSteps: Story = {
  args: {
    steps: [
      { number: 1, label: "STEP 1" },
      { number: 2, label: "STEP 2" },
      { number: 3, label: "STEP 3" },
      { number: 4, label: "STEP 4" },
    ],
    currentStep: 3,
    size: "md",
  },
};

export const FiveSteps: Story = {
  args: {
    steps: [
      { number: 1, label: "START" },
      { number: 2, label: "PROCESS" },
      { number: 3, label: "REVIEW" },
      { number: 4, label: "CONFIRM" },
      { number: 5, label: "COMPLETE" },
    ],
    currentStep: 2,
    size: "md",
  },
};

