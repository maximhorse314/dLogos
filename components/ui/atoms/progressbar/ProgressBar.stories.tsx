import type { Meta, StoryObj } from "@storybook/nextjs";
import { ProgressBar } from "./ProgressBar";

const meta: Meta<typeof ProgressBar> = {
  title: "Atoms/ProgressBar",
  component: ProgressBar,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "A customizable progress bar component with multiple variants (default, gold, purple, custom) and size options. Supports percentage labels, custom colors, animated fills, and accessible ARIA attributes. Built on Radix UI Progress primitives.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    value: {
      control: { type: "range", min: 0, max: 100, step: 1 },
      description: "Current progress value",
    },
    max: {
      control: { type: "number", min: 1, max: 200 },
      description: "Maximum progress value (default: 100)",
    },
    height: {
      control: { type: "select" },
      options: ["sm", "md", "lg"],
      description: "Height of the progress bar",
    },
    variant: {
      control: { type: "select" },
      options: ["default", "gold", "purple", "custom"],
      description: "Visual style variant with preset colors",
    },
    showLabel: {
      control: { type: "boolean" },
      description: "Display percentage label on the progress bar",
    },
    trackColor: {
      control: { type: "text" },
      description: "Custom background track color",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// Default progress bar
export const Default: Story = {
  args: {
    value: 75,
    showLabel: true,
  },
};

// Gold gradient (from your image)
export const GoldGradient: Story = {
  args: {
    value: 84,
    variant: "gold",
    showLabel: true,
    label: "84% Complete",
  },
};

// Purple gradient
export const PurpleGradient: Story = {
  args: {
    value: 60,
    variant: "purple",
    showLabel: true,
  },
};

// Custom gradient colors
export const CustomGradient: Story = {
  args: {
    value: 45,
    variant: "custom",
    customColors: {
      from: "#FF6B6B",
      to: "#4ECDC4"
    },
    showLabel: true,
  },
};

// Different heights
export const DifferentHeights: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600 mb-2">Small Height</p>
        <ProgressBar value={25} height="sm" showLabel />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Medium Height (Default)</p>
        <ProgressBar value={50} height="md" showLabel />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Large Height</p>
        <ProgressBar value={75} height="lg" showLabel />
      </div>
    </div>
  ),
};

// All variants
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600 mb-2">Default</p>
        <ProgressBar value={75} variant="default" showLabel />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Gold (Multi-color gradient)</p>
        <ProgressBar value={75} variant="gold" showLabel />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Purple Gradient</p>
        <ProgressBar value={75} variant="purple" showLabel />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Custom Gradient</p>
        <ProgressBar 
          value={75} 
          variant="custom" 
          customColors={{ from: "#FF6B6B", to: "#4ECDC4" }}
          showLabel 
        />
      </div>
    </div>
  ),
};

// Progress states
export const ProgressStates: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600 mb-2">0% - Not Started</p>
        <ProgressBar value={0} variant="gold" showLabel />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">25% - In Progress</p>
        <ProgressBar value={25} variant="gold" showLabel />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">50% - Halfway</p>
        <ProgressBar value={50} variant="gold" showLabel />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">75% - Almost Done</p>
        <ProgressBar value={75} variant="gold" showLabel />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">100% - Complete</p>
        <ProgressBar value={100} variant="gold" showLabel />
      </div>
    </div>
  ),
};

// Custom track colors
export const CustomTrackColors: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600 mb-2">Default Track</p>
        <ProgressBar value={60} variant="gold" showLabel />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Dark Track</p>
        <ProgressBar value={60} variant="gold" trackColor="bg-gray-800" showLabel />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Blue Track</p>
        <ProgressBar value={60} variant="gold" trackColor="bg-blue-100" showLabel />
      </div>
    </div>
  ),
};

// Without label
export const WithoutLabel: Story = {
  args: {
    value: 65,
    variant: "gold",
    showLabel: false,
  },
};

// Custom label
export const CustomLabel: Story = {
  args: {
    value: 84,
    variant: "gold",
    label: "3,654 Votes",
    showLabel: true,
  },
};

// Gold multi-color gradient
export const GoldMultiColor: Story = {
  args: {
    value: 84,
    variant: "gold",
    showLabel: true,
    label: "3,654 Votes",
  },
};
