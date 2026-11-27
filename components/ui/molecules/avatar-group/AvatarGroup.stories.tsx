import type { Meta, StoryObj } from "@storybook/nextjs";
import { AvatarGroup } from "./AvatarGroup";

const meta: Meta<typeof AvatarGroup> = {
  title: "Molecules/AvatarGroup",
  component: AvatarGroup,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "A collection component for displaying multiple avatars in an overlapping group. Supports configurable maximum visible avatars with a +N overflow indicator, multiple shape variants, size options, and spacing controls. Perfect for showing team members, participants, or supporters.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    max: {
      control: { type: "number", min: 1, max: 10 },
      description: "Maximum number of avatars to display before showing +N",
    },
    size: {
      control: { type: "select" },
      options: ["xs", "sm", "md", "lg", "xl"],
      description: "Size of individual avatars in the group",
    },
    variant: {
      control: { type: "select" },
      options: ["circle", "rounded", "hexagon"],
      description: "Shape variant for avatars",
    },
    spacing: {
      control: { type: "select" },
      options: ["tight", "normal", "loose"],
      description: "Spacing between overlapping avatars",
    },
    showCount: {
      control: { type: "boolean" },
      description: "Show total count of avatars (including hidden ones)",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// Mock avatar data
const mockAvatars = [
  {
    src: "https://images.unsplash.com/photo-1491528323818-fdd1faba62cc?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
    alt: "Person 1",
    name: "John Doe"
  },
  {
    src: "https://images.unsplash.com/photo-1550525811-e5869dd03032?ixlib=rb-1.2.1&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
    alt: "Person 2", 
    name: "Jane Smith"
  },
  {
    src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=2.25&w=256&h=256&q=80",
    alt: "Person 3",
    name: "Bob Wilson"
  },
  {
    src: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
    alt: "Person 4",
    name: "Alice Brown"
  },
  {
    src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?ixlib=rb-1.2.1&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
    alt: "Person 5",
    name: "Charlie Davis"
  }
];

// Default story
export const Default: Story = {
  args: {
    avatars: mockAvatars,
    max: 4,
    size: "md",
    variant: "circle",
    spacing: "normal",
    showCount: true,
  },
};

// Circle variant
export const Circle: Story = {
  args: {
    avatars: mockAvatars,
    max: 4,
    variant: "circle",
    size: "lg",
  },
};

// Rounded variant
export const Rounded: Story = {
  args: {
    avatars: mockAvatars,
    max: 4,
    variant: "rounded",
    size: "lg",
  },
};

// Hexagon variant
export const Hexagon: Story = {
  args: {
    avatars: mockAvatars,
    max: 4,
    variant: "hexagon",
    size: "lg",
  },
};

// Different sizes
export const DifferentSizes: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600 mb-2">Extra Small</p>
        <AvatarGroup avatars={mockAvatars} size="xs" max={3} />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Small</p>
        <AvatarGroup avatars={mockAvatars} size="sm" max={3} />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Medium</p>
        <AvatarGroup avatars={mockAvatars} size="md" max={3} />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Large</p>
        <AvatarGroup avatars={mockAvatars} size="lg" max={3} />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Extra Large</p>
        <AvatarGroup avatars={mockAvatars} size="xl" max={3} />
      </div>
    </div>
  ),
};

// Different spacing
export const DifferentSpacing: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600 mb-2">Tight Spacing</p>
        <AvatarGroup avatars={mockAvatars} spacing="tight" max={4} />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Normal Spacing</p>
        <AvatarGroup avatars={mockAvatars} spacing="normal" max={4} />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Loose Spacing</p>
        <AvatarGroup avatars={mockAvatars} spacing="loose" max={4} />
      </div>
    </div>
  ),
};

// All variants
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600 mb-2">Circle</p>
        <AvatarGroup avatars={mockAvatars} variant="circle" max={4} />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Rounded</p>
        <AvatarGroup avatars={mockAvatars} variant="rounded" max={4} />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Hexagon</p>
        <AvatarGroup avatars={mockAvatars} variant="hexagon" max={4} />
      </div>
    </div>
  ),
};

// With remaining count
export const WithRemainingCount: Story = {
  args: {
    avatars: mockAvatars,
    max: 3,
    showCount: true,
  },
};

// Without remaining count
export const WithoutRemainingCount: Story = {
  args: {
    avatars: mockAvatars,
    max: 3,
    showCount: false,
  },
};

// Interactive with click handler
export const Interactive: Story = {
  args: {
    avatars: mockAvatars,
    max: 4,
    onAvatarClick: (index, avatar) => {
      alert(`Clicked on ${avatar.name || avatar.alt} (index: ${index})`);
    },
  },
};

// Large group
export const LargeGroup: Story = {
  args: {
    avatars: [
      ...mockAvatars,
      {
        src: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?ixlib=rb-1.2.1&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
        alt: "Person 6",
        name: "Diana Prince"
      },
      {
        src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?ixlib=rb-1.2.1&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
        alt: "Person 7",
        name: "Eve Adams"
      }
    ],
    max: 4,
    showCount: true,
  },
};
