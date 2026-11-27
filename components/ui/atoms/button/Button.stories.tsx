import type { Meta, StoryObj } from "@storybook/nextjs";
import { Button } from "./Button";
import Link from "@/components/ui/atoms/typography/Link";
import { Icon } from "@/components/ui/atoms/icons/Icon";

const meta: Meta<typeof Button> = {
  title: "Atoms/Button",
  component: Button,
  args: {
    children: "Button",
  },
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "The app button. Three surface variants — primary (violet, the one loud button), secondary (the home page's soft fill: --dld-btn2 with --dld-ink, no border) and ghost (transparent, 1px hairline: the quiet / done state) — plus text, icon, iconDark, iconGhost. gold and primaryDark are deprecated and being deleted; money CTAs use their own gold-fill recipe. Sizes (sm, lg, iconXs, iconSm, iconMd, iconLg); lg carries a 12px corner, sm 8px and sizes (sm, lg, iconXs, iconSm, iconMd, iconLg). Supports custom styling, icons, loading states, and can be rendered as a link or custom element using the `asChild` prop with Radix UI Slot.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: { type: "select" },
      options: ["primary", "secondary", "ghost", "text", "icon", "iconDark", "iconGhost"],
      description: "Visual style variant of the button",
    },
    size: {
      control: { type: "select" },
      options: ["sm", "lg", "iconXs", "iconSm", "iconMd", "iconLg"],
      description: "Size of the button",
    },
    asChild: {
      control: { type: "boolean" },
      description: "Render as a child component (uses Radix UI Slot)",
    },
  },
};

export default meta;

type Story = StoryObj<typeof Button>;

export const PrimaryLarge: Story = {
  args: { 
    variant: "primary", 
    size: "lg",
    children: "PRIMARY"
  },
};

export const PrimarySmall: Story = {
  args: { 
    variant: "primary", 
    size: "sm",
    children: "PRIMARY"
  },
};

export const PrimaryTextLarge: Story = {
  args: { 
    variant: "primary", 
    size: "lg",
    children: "PRIMARY TEXT"
  },
};

export const PrimaryTextSmall: Story = {
  args: { 
    variant: "primary", 
    size: "sm",
    children: "PRIMARY TEXT"
  },
};

export const SecondaryLarge: Story = {
  args: { 
    variant: "secondary", 
    size: "lg",
    children: "SECONDARY"
  },
};

export const SecondarySmall: Story = {
  args: { 
    variant: "secondary", 
    size: "sm",
    children: "SECONDARY",
  },
};

export const GhostLarge: Story = {
  args: {
    variant: "ghost",
    size: "lg",
    children: "GHOST",
  },
};

export const GhostSmall: Story = {
  args: {
    variant: "ghost",
    size: "sm",
    children: "GHOST",
  },
};

export const AsChildLink: Story = {
  render: () => (
    <div className="space-y-4">
      <h3 className="text-dld-white text-lg font-medium">Button as Link (asChild)</h3>
      <div className="flex gap-4 items-center flex-wrap">
        <Button asChild variant="primary" size="lg">
          <Link href="/primary-link">PRIMARY LINK</Link>
        </Button>
        <Button asChild variant="secondary" size="lg" className="text-dld-black">
          <Link href="/secondary-link">SECONDARY LINK</Link>
        </Button>
        <Button asChild variant="primaryDark" size="lg">
          <Link href="/primary-dark-link">PRIMARY DARK LINK</Link>
        </Button>
      </div>
    </div>
  ),
};

export const AsChildAnchor: Story = {
  render: () => (
    <div className="space-y-4">
      <h3 className="text-dld-white text-lg font-medium">Button as Anchor (asChild)</h3>
      <div className="flex gap-4 items-center flex-wrap">
        <Button asChild variant="primary" size="lg">
          <a href="https://example.com" target="_blank" rel="noopener noreferrer">
            EXTERNAL LINK
          </a>
        </Button>
        <Button asChild variant="secondary" size="sm">
          <a href="mailto:contact@example.com">
            EMAIL LINK
          </a>
        </Button>
        <Button asChild variant="primaryDark" size="lg">
          <a href="#section" onClick={(e) => e.preventDefault()}>
            ANCHOR LINK
          </a>
        </Button>
      </div>
    </div>
  ),
};

export const AsChildComparison: Story = {
  render: () => (
    <div className="space-y-8">
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Regular Buttons</h3>
        <div className="flex gap-4 items-center">
          <Button variant="primary" size="lg">REGULAR PRIMARY</Button>
          <Button variant="secondary" size="lg">REGULAR SECONDARY</Button>
          <Button variant="primaryDark" size="lg">REGULAR PRIMARY DARK</Button>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">As Child (Link) Buttons</h3>
        <div className="flex gap-4 items-center">
          <Button asChild variant="primary" size="lg">
            <Link href="/primary">AS CHILD PRIMARY</Link>
          </Button>
          <Button asChild variant="secondary" size="lg">
            <Link href="/secondary">AS CHILD SECONDARY</Link>
          </Button>
          <Button asChild variant="primaryDark" size="lg">
            <Link href="/primary-dark">AS CHILD PRIMARY DARK</Link>
          </Button>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Custom Sizes with asChild</h3>
        <div className="flex gap-4 items-center flex-wrap">
          <Button asChild variant="primary" className="w-[200px]">
            <Link href="/wide">WIDE BUTTON</Link>
          </Button>
          <Button asChild variant="primaryDark" className="w-[150px] h-[60px]">
            <Link href="/custom">CUSTOM SIZE</Link>
          </Button>
          <Button asChild variant="secondary" className="w-full max-w-[300px]">
            <Link href="/full-width">FULL WIDTH</Link>
          </Button>
        </div>
      </div>
    </div>
  ),
};

export const AllVariants: Story = {
  render: () => (
    <div className="space-y-8">
      {/* Primary Buttons */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Primary Buttons</h3>
        <div className="flex gap-4 items-center">
          <Button variant="primary" size="lg">PRIMARY</Button>
          <Button variant="primary" size="sm">PRIMARY</Button>
        </div>
      </div>

      {/* Primary Dark Buttons */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Primary Text Buttons</h3>
        <div className="flex gap-4 items-center">
          <Button variant="primaryDark" size="lg">PRIMARY TEXT</Button>
          <Button variant="primaryDark" size="sm">PRIMARY TEXT</Button>
        </div>
      </div>

      {/* Secondary Buttons */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Secondary Buttons</h3>
        <div className="flex gap-4 items-center">
          <Button variant="secondary" size="lg">SECONDARY</Button>
          <Button variant="secondary" size="sm">SECONDARY</Button>
        </div>
      </div>

      {/* Ghost Buttons */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Ghost Buttons (quiet / done)</h3>
        <div className="flex gap-4 items-center">
          <Button variant="ghost" size="lg">GHOST</Button>
          <Button variant="ghost" size="sm">GHOST</Button>
        </div>
      </div>

      {/* Disabled States */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Disabled States</h3>
        <div className="flex gap-4 items-center">
          <Button variant="primary" size="lg" disabled>PRIMARY</Button>
          <Button variant="secondary" size="lg" disabled>SECONDARY</Button>
          <Button variant="ghost" size="lg" disabled>GHOST</Button>
          <Button variant="primaryDark" size="lg" disabled>PRIMARY TEXT</Button>
        </div>
      </div>
    </div>
  ),
};

// Icon Button Variants
export const IconButton: Story = {
  args: {
    variant: "icon",
    size: "iconMd",
    children: <Icon variant="x" className="w-5 h-5" />,
  },
};

export const IconButtonSizes: Story = {
  render: () => (
    <div className="space-y-6">
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Icon Button Sizes</h3>
        <div className="flex gap-4 items-center">
          <Button variant="icon" size="iconXs">
            <Icon variant="x" className="w-3 h-3" />
          </Button>
          <Button variant="icon" size="iconSm">
            <Icon variant="x" className="w-4 h-4" />
          </Button>
          <Button variant="icon" size="iconMd">
            <Icon variant="x" className="w-5 h-5" />
          </Button>
          <Button variant="icon" size="iconLg">
            <Icon variant="x" className="w-6 h-6" />
          </Button>
        </div>
      </div>
    </div>
  ),
};

export const IconButtonVariants: Story = {
  render: () => (
    <div className="space-y-6">
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Icon Button Variants</h3>
        <div className="flex gap-4 items-center">
          <Button variant="icon" size="iconMd">
            <Icon variant="x" className="w-5 h-5" />
          </Button>
          <Button variant="iconDark" size="iconMd">
            <Icon variant="x" className="w-5 h-5" />
          </Button>
          <Button variant="iconGhost" size="iconMd">
            <Icon variant="x" className="w-5 h-5" />
          </Button>
        </div>
      </div>
    </div>
  ),
};

// Text Button Variants
export const TextButton: Story = {
  args: {
    variant: "text",
    size: "lg",
    children: "Text Button",
    className: "text-dld-white",
  },
};

export const TextButtonWithCustomColors: Story = {
  render: () => (
    <div className="space-y-6 bg-gray-900 p-8">
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Text Buttons with Custom Colors</h3>
        <div className="flex flex-col gap-4">
          <Button variant="text" size="lg" className="text-dld-white">
            White Text Button
          </Button>
          <Button variant="text" size="lg" className="text-blue-400">
            Blue Text Button
          </Button>
          <Button variant="text" size="lg" className="text-green-400">
            Green Text Button
          </Button>
          <Button variant="text" size="lg" className="text-purple-400">
            Purple Text Button
          </Button>
        </div>
      </div>
    </div>
  ),
};

export const TextButtonSizes: Story = {
  render: () => (
    <div className="space-y-6 bg-gray-900 p-8">
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Text Button Sizes</h3>
        <div className="flex flex-col gap-4">
          <Button variant="text" size="sm" className="text-dld-white">
            Small Text Button
          </Button>
          <Button variant="text" size="lg" className="text-dld-white">
            Large Text Button
          </Button>
        </div>
      </div>
    </div>
  ),
};

export const IconButtonWithDifferentIcons: Story = {
  render: () => (
    <div className="space-y-6">
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Icon Buttons with Different Icons</h3>
        <div className="flex gap-4 items-center flex-wrap">
          <Button variant="icon" size="iconMd">
            <Icon variant="x" className="w-5 h-5" />
          </Button>
          <Button variant="icon" size="iconMd">
            <Icon variant="plus" className="w-5 h-5" />
          </Button>
          <Button variant="icon" size="iconMd">
            <Icon variant="search" className="w-5 h-5" />
          </Button>
          <Button variant="icon" size="iconMd">
            <Icon variant="heart" className="w-5 h-5" />
          </Button>
          <Button variant="icon" size="iconMd">
            <Icon variant="share" className="w-5 h-5" />
          </Button>
          <Button variant="icon" size="iconMd">
            <Icon variant="comment" className="w-5 h-5" />
          </Button>
        </div>
      </div>
    </div>
  ),
};

export const IconButtonStates: Story = {
  render: () => (
    <div className="space-y-6">
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Icon Button States</h3>
        <div className="flex gap-4 items-center">
          <Button variant="icon" size="iconMd">
            <Icon variant="x" className="w-5 h-5" />
          </Button>
          <Button variant="icon" size="iconMd" disabled>
            <Icon variant="x" className="w-5 h-5" />
          </Button>
          <Button variant="iconDark" size="iconMd">
            <Icon variant="x" className="w-5 h-5" />
          </Button>
          <Button variant="iconDark" size="iconMd" disabled>
            <Icon variant="x" className="w-5 h-5" />
          </Button>
        </div>
      </div>
    </div>
  ),
};
