import type { Meta, StoryObj } from "@storybook/nextjs";
import { TagGroup } from "./TagGroup";

const meta: Meta<typeof TagGroup> = {
  title: "Molecules/TagGroup",
  component: TagGroup,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: "A group of tags displayed together. Supports wrapping, horizontal scrolling, and limiting visible tags. Used to display user badges, categories, or labels.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    tags: {
      control: "object",
      description: "Array of tag labels to display",
    },
    variant: {
      control: "select",
      options: ["default", "primary", "secondary", "accent", "success", "warning", "error"],
      description: "Visual style variant for all tags",
    },
    size: {
      control: "select",
      options: ["xs", "sm", "md"],
      description: "Size of all tags",
    },
    layout: {
      control: "select",
      options: ["horizontal", "wrap"],
      description: "Layout mode - wrap or horizontal scroll",
    },
    alignment: {
      control: "select",
      options: ["start", "center", "end"],
      description: "Alignment of tags within container",
    },
    maxVisible: {
      control: "number",
      description: "Maximum number of visible tags (shows +N for remaining)",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    tags: ["Tastemaker Elite", "100+ Successful", "Early Adopter", "Viral Nominator"],
    variant: "default",
    size: "sm",
    layout: "wrap",
    alignment: "start",
  },
};

export const CenterAligned: Story = {
  args: {
    tags: ["Verified", "Top Contributor", "Community Leader"],
    variant: "default",
    size: "sm",
    layout: "wrap",
    alignment: "center",
  },
  parameters: {
    docs: {
      description: {
        story: "Tags centered within the container.",
      },
    },
  },
};

export const PrimaryVariant: Story = {
  args: {
    tags: ["Featured", "Premium", "VIP", "Exclusive"],
    variant: "primary",
    size: "sm",
    layout: "wrap",
    alignment: "start",
  },
  parameters: {
    docs: {
      description: {
        story: "Tag group with primary variant styling.",
      },
    },
  },
};

export const AccentVariant: Story = {
  args: {
    tags: ["Gold Status", "Elite Member", "Ambassador"],
    variant: "accent",
    size: "sm",
    layout: "wrap",
    alignment: "start",
  },
  parameters: {
    docs: {
      description: {
        story: "Tag group with accent (gold) variant styling.",
      },
    },
  },
};

export const LimitedVisible: Story = {
  args: {
    tags: [
      "Hall of Fame",
      "1000+ Nominations",
      "Verified Influencer",
      "Platinum Status",
      "Ambassador",
      "Trendsetter",
      "Community Leader",
      "Top Contributor",
    ],
    variant: "default",
    size: "sm",
    layout: "wrap",
    alignment: "start",
    maxVisible: 4,
  },
  parameters: {
    docs: {
      description: {
        story: "Shows only first 4 tags with a +N indicator for remaining tags.",
      },
    },
  },
};

export const HorizontalScroll: Story = {
  args: {
    tags: ["Tag 1", "Tag 2", "Tag 3", "Tag 4", "Tag 5", "Tag 6", "Tag 7", "Tag 8"],
    variant: "default",
    size: "sm",
    layout: "horizontal",
    alignment: "start",
  },
  parameters: {
    docs: {
      description: {
        story: "Tags in horizontal scrollable layout (no wrapping).",
      },
    },
  },
};

export const ExtraSmallTags: Story = {
  args: {
    tags: ["Compact", "Small", "Tiny", "Mini"],
    variant: "default",
    size: "xs",
    layout: "wrap",
    alignment: "center",
  },
  parameters: {
    docs: {
      description: {
        story: "Extra small tags for compact displays.",
      },
    },
  },
};

export const MediumTags: Story = {
  args: {
    tags: ["Large Label", "Big Tag", "Prominent"],
    variant: "primary",
    size: "md",
    layout: "wrap",
    alignment: "start",
  },
  parameters: {
    docs: {
      description: {
        story: "Medium-sized tags for more prominent displays.",
      },
    },
  },
};

export const FewTags: Story = {
  args: {
    tags: ["Single Badge"],
    variant: "accent",
    size: "sm",
    layout: "wrap",
    alignment: "center",
  },
  parameters: {
    docs: {
      description: {
        story: "Works well with just a single tag.",
      },
    },
  },
};

export const ManyTags: Story = {
  args: {
    tags: [
      "Achievement 1",
      "Achievement 2",
      "Achievement 3",
      "Achievement 4",
      "Achievement 5",
      "Achievement 6",
      "Achievement 7",
      "Achievement 8",
      "Achievement 9",
      "Achievement 10",
    ],
    variant: "success",
    size: "sm",
    layout: "wrap",
    alignment: "start",
  },
  parameters: {
    docs: {
      description: {
        story: "Handles many tags gracefully with wrapping.",
      },
    },
  },
};

