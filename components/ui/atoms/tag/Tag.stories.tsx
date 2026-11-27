import type { Meta, StoryObj } from "@storybook/nextjs";
import { Tag } from "./Tag";

const meta: Meta<typeof Tag> = {
  title: "Atoms/Tag",
  component: Tag,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: "A small label/badge component for displaying tags, categories, or status indicators. Used individually or grouped together in TagGroup.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    label: {
      control: "text",
      description: "Text content of the tag",
    },
    variant: {
      control: "select",
      options: ["default", "primary", "secondary", "accent", "success", "warning", "error"],
      description: "Visual style variant",
    },
    size: {
      control: "select",
      options: ["xs", "sm", "md", "lg"],
      description: "Size of the tag",
    },
    textVariant: {
      control: "select",
      options: ["h1", "h2", "h3", "h4", "h5", "h6", "subheadline", "bodyL", "bodyM", "bodyS", "caption", "linkL", "linkS"],
      description: "Typography variant for the text",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    label: "Tastemaker Elite",
    variant: "default",
    size: "sm",
  },
};

export const Primary: Story = {
  args: {
    label: "Featured",
    variant: "primary",
    size: "sm",
  },
};

export const Secondary: Story = {
  args: {
    label: "Verified",
    variant: "secondary",
    size: "sm",
  },
};

export const Accent: Story = {
  args: {
    label: "Gold Status",
    variant: "accent",
    size: "sm",
  },
};

export const Success: Story = {
  args: {
    label: "Active",
    variant: "success",
    size: "sm",
  },
};

export const Warning: Story = {
  args: {
    label: "Pending",
    variant: "warning",
    size: "sm",
  },
};

export const Error: Story = {
  args: {
    label: "Blocked",
    variant: "error",
    size: "sm",
  },
};

export const ExtraSmall: Story = {
  args: {
    label: "XS Tag",
    variant: "default",
    size: "xs",
  },
  parameters: {
    docs: {
      description: {
        story: "Extra small size for compact displays.",
      },
    },
  },
};

export const Medium: Story = {
  args: {
    label: "Medium Tag",
    variant: "primary",
    size: "md",
  },
  parameters: {
    docs: {
      description: {
        story: "Medium size for more prominent displays.",
      },
    },
  },
};

export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Tag label="Default" variant="default" />
      <Tag label="Primary" variant="primary" />
      <Tag label="Secondary" variant="secondary" />
      <Tag label="Accent" variant="accent" />
      <Tag label="Success" variant="success" />
      <Tag label="Warning" variant="warning" />
      <Tag label="Error" variant="error" />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "All available variants displayed together.",
      },
    },
  },
};

export const AllSizes: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Tag label="Extra Small" variant="primary" size="xs" />
      <Tag label="Small" variant="primary" size="sm" />
      <Tag label="Medium" variant="primary" size="md" />
      <Tag label="Large" variant="primary" size="lg" />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "All available sizes displayed together.",
      },
    },
  },
};

export const WithTextVariants: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Tag label="Body S (Default)" variant="primary" textVariant="bodyS" />
        <Tag label="Body M" variant="primary" textVariant="bodyM" />
        <Tag label="Body L" variant="primary" textVariant="bodyL" />
      </div>
      <div className="flex items-center gap-3">
        <Tag label="Caption" variant="primary" textVariant="caption" />
        <Tag label="Subheadline" variant="primary" textVariant="subheadline" />
        <Tag label="H6" variant="primary" textVariant="h6" />
      </div>
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "Different typography variants for tag text.",
      },
    },
  },
};

export const LargeWithCustomText: Story = {
  args: {
    label: "Nutrition",
    variant: "default",
    size: "lg",
    textVariant: "bodyM",
    className: "dark:bg-dld-black",
    textClassName: "bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent",
  },
  parameters: {
    docs: {
      description: {
        story: "Large tag with custom text styling (as used in MetricHubDiagram).",
      },
    },
  },
};

