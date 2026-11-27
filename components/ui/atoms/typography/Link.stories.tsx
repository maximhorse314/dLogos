import type { Meta, StoryObj } from "@storybook/nextjs";
import Link from "./Link";

const meta: Meta<typeof Link> = {
  title: "Atoms/Link",
  component: Link,
  args: {
    children: "The quick brown fox jumps over the lazy dog",
  },
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "A styled link component built on Next.js Link with typography variants. Supports internal and external navigation with customizable text styling via the `textClassName` prop. Available in multiple size variants (linkL, linkS).",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: { type: "select" },
      options: ["linkL", "linkS"],
      description: "Link typography variant for size and styling",
    },
    href: {
      control: { type: "text" },
      description: "URL or path to navigate to",
    },
    textClassName: {
      control: { type: "text" },
      description: "Additional CSS classes for the text styling",
    },
  },
};

export default meta;

type Story = StoryObj<typeof Text>;

export const Variants: Story = {
  render: () => (
    <div className="space-y-3">
      <Link variant="linkL" href="#" textClassName="text-dld-white/80 block">Link L</Link>
      <Link variant="linkS" href="#" textClassName="text-dld-white/80">Link S</Link>
    </div>
  ),
};


