import type { Meta, StoryObj } from "@storybook/nextjs";
import { ListCard } from "./ListCard";

const meta: Meta<typeof ListCard> = {
  title: "Organisms/Cards/ListCard",
  component: ListCard,
  parameters: {
    layout: "centered",
    backgrounds: {
      default: "dark",
    },
    docs: {
      description: {
        component: "A card component for displaying a titled list with optional icons. Perfect for feature lists, requirements, benefits, or any bullet-point style content. Both title icon and item icons are optional. Supports multiple variants and spacing options.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "outlined", "minimal"],
      description: "Visual style variant of the card",
    },
    itemSpacing: {
      control: "select",
      options: ["tight", "comfortable", "relaxed"],
      description: "Spacing between list items",
    },
    title: {
      control: "text",
      description: "Main title of the card",
    },
    caption: {
      control: "text",
      description: "Optional caption text displayed below the title (e.g., '0-5K listeners')",
    },
    subtitle: {
      control: "text",
      description: "Optional subtitle displayed after title section (e.g., 'Grow by letting your first 500 fans shape your show')",
    },
    titleIcon: {
      control: "text",
      description: "Icon to display next to the title",
    },
    titleIconClassName: {
      control: "text",
      description: "Custom className for the title icon background (e.g., 'bg-purple-600'). Defaults to 'bg-dld-grey' if not specified",
    },
    itemIcon: {
      control: "text",
      description: "Icon to display for each list item (optional - no icon if not provided)",
    },
  },
};

export default meta;

type Story = StoryObj<typeof ListCard>;

// ============ Default Stories ============

export const Default: Story = {
  args: {
    title: "No tech or launch prerequisites",
    titleIcon: "earOff",
    items: [
      "✗\u00A0\u00A0 Chasing guests with no leverage",
      "✗\u00A0\u00A0 No token bonding curves",
      "✗\u00A0\u00A0 No smart contract",
      "✗\u00A0\u00A0 Onboard without wallet",
    ],
  },
};

export const WithoutItemIcon: Story = {
  args: {
    title: "Simple List",
    titleIcon: "earOff",
    items: [
      "No NFT minting",
      "No token bonding curves",
      "No smart contract",
      "Onboard without wallet",
    ],
    // itemIcon is not provided - no icons for list items
  },
};

export const WithCaption: Story = {
  args: {
    title: "Early",
    caption: "0-5K listeners",
    titleIcon: "live",
    titleIconClassName: "bg-purple-600",
    items: [
      "Direct fan voting",
      "Guest suggestions",
      "Topic validation",
      "Community building",
    ],
    itemIcon: "check",
  },
};

export const WithSubtitle: Story = {
  args: {
    title: "Early",
    caption: "0-5K listeners",
    subtitle: "Grow by letting your first 500 fans shape your show",
    titleIcon: "live",
    titleIconClassName: "bg-purple-600",
    items: [
      "Direct fan voting",
      "Guest suggestions",
      "Topic validation",
      "Community building",
    ],
    itemIcon: "check",
  },
};

export const WithAllFeatures: Story = {
  args: {
    title: "Growth Stage",
    caption: "5K-50K listeners",
    subtitle: "Scale your podcast with proven audience engagement strategies",
    titleIcon: "award",
    titleIconClassName: "bg-amber-500",
    items: [
      "Advanced analytics",
      "Automated campaigns",
      "Guest booking pipeline",
      "Sponsorship opportunities",
    ],
    itemIcon: "check",
  },
};

export const WithoutTitleIcon: Story = {
  args: {
    title: "Key Features",
    items: [
      "Easy to integrate",
      "Fully customizable",
      "Mobile responsive",
      "Dark mode support",
    ],
    itemIcon: "check",
  },
};

export const CustomItemIcon: Story = {
  args: {
    title: "Premium Benefits",
    titleIcon: "star",
    items: [
      "Priority support",
      "Advanced analytics",
      "Custom branding",
      "API access",
    ],
    itemIcon: "star",
  },
};

// ============ Variant Stories ============

export const OutlinedVariant: Story = {
  args: {
    title: "Security Features",
    titleIcon: "featured",
    items: [
      "End-to-end encryption",
      "Two-factor authentication",
      "Regular security audits",
      "GDPR compliant",
    ],
    itemIcon: "check",
    variant: "outlined",
  },
};

export const MinimalVariant: Story = {
  args: {
    title: "Simple Requirements",
    titleIcon: "comment",
    items: [
      "Basic knowledge of React",
      "Node.js installed",
      "Text editor",
    ],
    itemIcon: "check",
    variant: "minimal",
  },
};

// ============ Spacing Stories ============

export const TightSpacing: Story = {
  args: {
    title: "Quick List",
    items: [
      "Item one",
      "Item two",
      "Item three",
      "Item four",
    ],
    itemIcon: "check",
    itemSpacing: "tight",
  },
};

export const RelaxedSpacing: Story = {
  args: {
    title: "Detailed Features",
    titleIcon: "view",
    items: [
      "Comprehensive documentation",
      "Video tutorials and guides",
      "Active community support",
      "Regular feature updates",
    ],
    itemIcon: "check",
    itemSpacing: "relaxed",
  },
};

// ============ Use Case Examples ============

export const TechnicalRequirements: Story = {
  args: {
    title: "System Requirements",
    titleIcon: "check2",
    items: [
      "Windows 10 or macOS 12+",
      "8GB RAM minimum",
      "500MB free disk space",
      "Internet connection",
    ],
    itemIcon: "check",
    variant: "outlined",
  },
};

export const ProductBenefits: Story = {
  args: {
    title: "Why Choose Us",
    titleIcon: "award",
    items: [
      "Save up to 80% on development time",
      "Built-in best practices",
      "Enterprise-ready security",
      "Scalable architecture",
      "24/7 customer support",
    ],
    itemIcon: "check",
    variant: "default",
  },
};

export const PodcastFeatures: Story = {
  args: {
    title: "For Podcasters",
    titleIcon: "live",
    items: [
      "Grow audience engagement",
      "Let fans vote on guests",
      "Create viral moments",
      "Track performance metrics",
    ],
    itemIcon: "check",
  },
};

// ============ Comparison View ============

export const VariantComparison: Story = {
  render: () => (
    <div className="flex flex-col lg:flex-row gap-8 p-8 max-w-6xl">
      <ListCard
        variant="default"
        title="Default Variant"
        titleIcon="featured"
        items={[
          "Solid background",
          "Subtle border",
          "Best for emphasis",
        ]}
        itemIcon="check"
      />
      <ListCard
        variant="outlined"
        title="Outlined Variant"
        titleIcon="featured"
        items={[
          "Transparent background",
          "Bold border",
          "Modern appearance",
        ]}
        itemIcon="check"
      />
      <ListCard
        variant="minimal"
        title="Minimal Variant"
        titleIcon="featured"
        items={[
          "No background",
          "No border",
          "Clean and simple",
        ]}
        itemIcon="check"
      />
    </div>
  ),
};

export const SpacingComparison: Story = {
  render: () => (
    <div className="flex flex-col lg:flex-row gap-8 p-8 max-w-6xl">
      <ListCard
        title="Tight Spacing"
        items={["Compact", "Dense", "Space-efficient"]}
        itemIcon="check"
        itemSpacing="tight"
      />
      <ListCard
        title="Comfortable Spacing"
        items={["Balanced", "Default", "Easy to read"]}
        itemIcon="check"
        itemSpacing="comfortable"
      />
      <ListCard
        title="Relaxed Spacing"
        items={["Spacious", "Airy", "Premium feel"]}
        itemIcon="check"
        itemSpacing="relaxed"
      />
    </div>
  ),
};

export const RealWorldExample: Story = {
  render: () => (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 p-8 max-w-6xl">
      <ListCard
        title="No tech or launch prerequisites"
        titleIcon="earOff"
        items={[
          "No NFT minting",
          "No token bonding curves",
          "No smart contract",
          "Onboard without wallet",
        ]}
        itemIcon="check"
      />
      <ListCard
        title="Built for creators"
        titleIcon="star"
        items={[
          "Simple setup process",
          "Intuitive dashboard",
          "Real-time analytics",
          "Community tools",
        ]}
        itemIcon="check"
      />
    </div>
  ),
};

export const PodcastGrowthStages: Story = {
  render: () => (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 p-8 max-w-7xl">
      <ListCard
        title="Early"
        caption="0-5K listeners"
        subtitle="Grow by letting your first 500 fans shape your show"
        titleIcon="live"
        titleIconClassName="bg-purple-600"
        items={[
          "Direct fan voting",
          "Guest suggestions",
          "Topic validation",
          "Community building",
        ]}
        itemIcon="check"
      />
      <ListCard
        title="Growth"
        caption="5K-50K listeners"
        subtitle="Scale your audience with data-driven insights"
        titleIcon="award"
        titleIconClassName="bg-amber-500"
        items={[
          "Advanced analytics",
          "Automated campaigns",
          "Guest booking pipeline",
          "Sponsorship tools",
        ]}
        itemIcon="check"
      />
      <ListCard
        title="Established"
        caption="50K+ listeners"
        subtitle="Maximize impact with enterprise features"
        titleIcon="star"
        titleIconClassName="bg-green-500"
        items={[
          "White-label solutions",
          "API access",
          "Dedicated support",
          "Custom integrations",
        ]}
        itemIcon="check"
      />
    </div>
  ),
};

