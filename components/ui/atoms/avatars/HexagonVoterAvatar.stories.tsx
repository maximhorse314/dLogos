import type { Meta, StoryObj } from "@storybook/nextjs";
import { HexagonVoterAvatar } from "./HexagonVoterAvatar";

const meta: Meta<typeof HexagonVoterAvatar> = {
  title: "Atoms/HexagonVoterAvatar",
  component: HexagonVoterAvatar,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: "A hexagon-shaped avatar specifically designed for voters/fans. Features fallback initials when image is unavailable, multiple sizes, and click interactions.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    size: {
      control: "select",
      options: ["xs", "sm", "md", "lg", "xl"],
      description: "Size of the avatar",
    },
    clickable: {
      control: "boolean",
      description: "Whether the avatar is clickable with hover effects",
    },
    src: {
      control: "text",
      description: "Image source URL",
    },
    alt: {
      control: "text",
      description: "Alt text for the image",
    },
    initials: {
      control: "text",
      description: "Fallback initials when image is unavailable",
    },
  },
};

export default meta;
type Story = StoryObj<typeof HexagonVoterAvatar>;

const mockAvatar = {
  src: "https://randomuser.me/api/portraits/men/32.jpg",
  alt: "John Doe",
  initials: "JD",
};

export const Default: Story = {
  args: {
    src: mockAvatar.src,
    alt: mockAvatar.alt,
    initials: mockAvatar.initials,
    size: "md",
  },
};

export const WithImage: Story = {
  args: {
    src: mockAvatar.src,
    alt: mockAvatar.alt,
    initials: mockAvatar.initials,
    size: "lg",
  },
};

export const WithFallback: Story = {
  args: {
    src: null,
    alt: "No Image User",
    initials: "NI",
    size: "lg",
  },
};

export const BrokenImage: Story = {
  args: {
    src: "https://invalid-url-that-will-fail.com/image.jpg",
    alt: "Broken Image User",
    initials: "BI",
    size: "lg",
  },
};

export const Clickable: Story = {
  args: {
    src: mockAvatar.src,
    alt: mockAvatar.alt,
    initials: mockAvatar.initials,
    size: "lg",
    clickable: true,
    onClick: () => alert("Avatar clicked!"),
  },
};

export const AllSizes: Story = {
  render: () => (
    <div className="flex items-center gap-4 p-4">
      <div className="flex flex-col items-center gap-2">
        <HexagonVoterAvatar src={mockAvatar.src} alt={mockAvatar.alt} initials={mockAvatar.initials} size="xs" />
        <span className="text-xs text-gray-500">xs</span>
      </div>
      <div className="flex flex-col items-center gap-2">
        <HexagonVoterAvatar src={mockAvatar.src} alt={mockAvatar.alt} initials={mockAvatar.initials} size="sm" />
        <span className="text-xs text-gray-500">sm</span>
      </div>
      <div className="flex flex-col items-center gap-2">
        <HexagonVoterAvatar src={mockAvatar.src} alt={mockAvatar.alt} initials={mockAvatar.initials} size="md" />
        <span className="text-xs text-gray-500">md</span>
      </div>
      <div className="flex flex-col items-center gap-2">
        <HexagonVoterAvatar src={mockAvatar.src} alt={mockAvatar.alt} initials={mockAvatar.initials} size="lg" />
        <span className="text-xs text-gray-500">lg</span>
      </div>
      <div className="flex flex-col items-center gap-2">
        <HexagonVoterAvatar src={mockAvatar.src} alt={mockAvatar.alt} initials={mockAvatar.initials} size="xl" />
        <span className="text-xs text-gray-500">xl</span>
      </div>
    </div>
  ),
};

export const AllSizesFallback: Story = {
  render: () => (
    <div className="flex items-center gap-4 p-4">
      <div className="flex flex-col items-center gap-2">
        <HexagonVoterAvatar src={null} alt="XS User" initials="XS" size="xs" />
        <span className="text-xs text-gray-500">xs</span>
      </div>
      <div className="flex flex-col items-center gap-2">
        <HexagonVoterAvatar src={null} alt="SM User" initials="SM" size="sm" />
        <span className="text-xs text-gray-500">sm</span>
      </div>
      <div className="flex flex-col items-center gap-2">
        <HexagonVoterAvatar src={null} alt="MD User" initials="MD" size="md" />
        <span className="text-xs text-gray-500">md</span>
      </div>
      <div className="flex flex-col items-center gap-2">
        <HexagonVoterAvatar src={null} alt="LG User" initials="LG" size="lg" />
        <span className="text-xs text-gray-500">lg</span>
      </div>
      <div className="flex flex-col items-center gap-2">
        <HexagonVoterAvatar src={null} alt="XL User" initials="XL" size="xl" />
        <span className="text-xs text-gray-500">xl</span>
      </div>
    </div>
  ),
};

export const StackedGroup: Story = {
  render: () => (
    <div className="flex items-center -space-x-2 p-4">
      <HexagonVoterAvatar 
        src="https://randomuser.me/api/portraits/men/32.jpg" 
        alt="User 1" 
        initials="U1" 
        size="md" 
        className="z-30"
      />
      <HexagonVoterAvatar 
        src="https://randomuser.me/api/portraits/women/44.jpg" 
        alt="User 2" 
        initials="U2" 
        size="md"
        className="z-20"
      />
      <HexagonVoterAvatar 
        src="https://randomuser.me/api/portraits/men/67.jpg" 
        alt="User 3" 
        initials="U3" 
        size="md"
        className="z-10"
      />
      <HexagonVoterAvatar 
        src={null} 
        alt="More Users" 
        initials="+5" 
        size="md"
        className="z-0"
      />
    </div>
  ),
};

export const InTableContext: Story = {
  render: () => (
    <div className="bg-white dark:bg-gray-900 p-6 rounded-lg border">
      <h3 className="text-sm font-semibold text-gray-500 mb-4">Recent Voters</h3>
      <div className="flex items-center -space-x-2">
        <HexagonVoterAvatar 
          src="https://randomuser.me/api/portraits/men/32.jpg" 
          alt="John Doe" 
          initials="JD" 
          size="md"
          clickable
          className="z-40"
        />
        <HexagonVoterAvatar 
          src="https://randomuser.me/api/portraits/women/44.jpg" 
          alt="Jane Smith" 
          initials="JS" 
          size="md"
          clickable
          className="z-30"
        />
        <HexagonVoterAvatar 
          src="https://randomuser.me/api/portraits/men/67.jpg" 
          alt="Bob Wilson" 
          initials="BW" 
          size="md"
          clickable
          className="z-20"
        />
        <HexagonVoterAvatar 
          src={null} 
          alt="Alice Brown" 
          initials="AB" 
          size="md"
          clickable
          className="z-10"
        />
        <div className="w-10 h-10 bg-gray-100 dark:bg-gray-800 rounded-lg flex items-center justify-center z-0 border-2 border-white dark:border-gray-900">
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">+12</span>
        </div>
      </div>
      <button className="text-xs text-purple-600 hover:underline mt-2">view all</button>
    </div>
  ),
};

