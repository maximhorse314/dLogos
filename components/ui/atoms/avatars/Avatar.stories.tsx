import type { Meta, StoryObj } from "@storybook/nextjs";
import { Avatar } from "./Avatar";

const meta: Meta<typeof Avatar> = {
  title: "Atoms/Avatar",
  component: Avatar,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A flexible avatar component supporting multiple shapes (circle, rounded, hexagon) and sizes (xs to xl) plus custom Tailwind size classes such as `size-[96px]` or `w-20 h-20`. Features fallback initials, loading states, and optional click interactions.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    size: {
      control: { type: "text" },
      description:
        "Avatar size. Accepts tokens (xs, sm, md, lg, xl) or custom Tailwind sizes e.g. `size-[96px]`, `w-20 h-20`.",
    },
    variant: {
      control: { type: "select" },
      options: ["circle", "rounded", "hexagon"],
      description: "Avatar shape variant",
    },
    clickable: {
      control: { type: "boolean" },
      description: "Enable hover and click interactions",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// Mock avatar data
const mockAvatar = {
  src: "https://images.unsplash.com/photo-1491528323818-fdd1faba62cc?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
  alt: "John Doe",
  name: "John Doe"
};

// Default story
export const Default: Story = {
  args: {
    src: mockAvatar.src,
    alt: mockAvatar.alt,
    name: mockAvatar.name,
    size: "md",
    variant: "circle",
    clickable: false,
  },
};

// Circle variant
export const Circle: Story = {
  args: {
    src: mockAvatar.src,
    alt: mockAvatar.alt,
    name: mockAvatar.name,
    size: "lg",
    variant: "circle",
  },
};

// Rounded variant
export const Rounded: Story = {
  args: {
    src: mockAvatar.src,
    alt: mockAvatar.alt,
    name: mockAvatar.name,
    size: "lg",
    variant: "rounded",
  },
};

// Hexagon variant
export const Hexagon: Story = {
  args: {
    src: mockAvatar.src,
    alt: mockAvatar.alt,
    name: mockAvatar.name,
    size: "lg",
    variant: "hexagon",
  },
};

// Different sizes
export const DifferentSizes: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600 mb-2">Extra Small</p>
        <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="xs" />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Small</p>
        <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="sm" />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Medium</p>
        <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="md" />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Large</p>
        <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="lg" />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Extra Large</p>
        <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="xl" />
      </div>
    </div>
  ),
};

export const CustomSizes: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600 mb-2">Custom 96px (size-[96px])</p>
        <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="size-[96px]" />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Custom 120px (size-[120px])</p>
        <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="size-[120px]" variant="rounded" />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Custom width/height (w-20 h-20)</p>
        <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="w-20 h-20" variant="hexagon" />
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
        <Avatar src={mockAvatar.src} alt={mockAvatar.alt} variant="circle" size="lg" />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Rounded</p>
        <Avatar src={mockAvatar.src} alt={mockAvatar.alt} variant="rounded" size="lg" />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Hexagon</p>
        <Avatar src={mockAvatar.src} alt={mockAvatar.alt} variant="hexagon" size="lg" />
      </div>
    </div>
  ),
};

// Clickable avatar
export const Clickable: Story = {
  args: {
    src: mockAvatar.src,
    alt: mockAvatar.alt,
    name: mockAvatar.name,
    size: "lg",
    variant: "circle",
    clickable: true,
    onClick: () => alert(`Clicked on ${mockAvatar.name}`),
  },
};

// Non-clickable avatar
export const NonClickable: Story = {
  args: {
    src: mockAvatar.src,
    alt: mockAvatar.alt,
    name: mockAvatar.name,
    size: "lg",
    variant: "circle",
    clickable: false,
  },
};

// Different avatars showcase
export const DifferentAvatars: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600 mb-2">Person 1</p>
        <Avatar 
          src="https://images.unsplash.com/photo-1491528323818-fdd1faba62cc?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80"
          alt="Person 1"
          name="John Doe"
          size="lg"
          variant="circle"
        />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Person 2</p>
        <Avatar 
          src="https://images.unsplash.com/photo-1550525811-e5869dd03032?ixlib=rb-1.2.1&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80"
          alt="Person 2"
          name="Jane Smith"
          size="lg"
          variant="rounded"
        />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Person 3</p>
        <Avatar 
          src="https://images.unsplash.com/photo-1500648767791-00dcc994a43e?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=2.25&w=256&h=256&q=80"
          alt="Person 3"
          name="Bob Wilson"
          size="lg"
          variant="hexagon"
        />
      </div>
    </div>
  ),
};

// Size comparison with all variants
export const SizeComparison: Story = {
  render: () => (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-4">Circle Variant</h3>
        <div className="flex items-center space-x-4">
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="xs" variant="circle" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="sm" variant="circle" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="md" variant="circle" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="lg" variant="circle" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="xl" variant="circle" />
        </div>
      </div>
      <div>
        <h3 className="text-lg font-semibold mb-4">Rounded Variant</h3>
        <div className="flex items-center space-x-4">
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="xs" variant="rounded" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="sm" variant="rounded" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="md" variant="rounded" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="lg" variant="rounded" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="xl" variant="rounded" />
        </div>
      </div>
      <div>
        <h3 className="text-lg font-semibold mb-4">Hexagon Variant</h3>
        <div className="flex items-center space-x-4">
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="xs" variant="hexagon" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="sm" variant="hexagon" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="md" variant="hexagon" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="lg" variant="hexagon" />
          <Avatar src={mockAvatar.src} alt={mockAvatar.alt} size="xl" variant="hexagon" />
        </div>
      </div>
    </div>
  ),
};

// Interactive examples
export const Interactive: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600 mb-2">Clickable Circle Avatar</p>
        <Avatar 
          src={mockAvatar.src} 
          alt={mockAvatar.alt} 
          name={mockAvatar.name}
          size="lg" 
          variant="circle" 
          clickable={true}
          onClick={() => alert(`Clicked on ${mockAvatar.name}`)}
        />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Clickable Rounded Avatar</p>
        <Avatar 
          src={mockAvatar.src} 
          alt={mockAvatar.alt} 
          name={mockAvatar.name}
          size="lg" 
          variant="rounded" 
          clickable={true}
          onClick={() => alert(`Clicked on ${mockAvatar.name}`)}
        />
      </div>
      <div>
        <p className="text-sm text-gray-600 mb-2">Clickable Hexagon Avatar</p>
        <Avatar 
          src={mockAvatar.src} 
          alt={mockAvatar.alt} 
          name={mockAvatar.name}
          size="lg" 
          variant="hexagon" 
          clickable={true}
          onClick={() => alert(`Clicked on ${mockAvatar.name}`)}
        />
      </div>
    </div>
  ),
};
