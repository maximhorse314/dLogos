import type { Meta, StoryObj } from "@storybook/nextjs";
import { PerfectMatchBadge } from "./PerfectMatchBadge";

const meta: Meta<typeof PerfectMatchBadge> = {
  title: "Organisms/PerfectMatchBadge",
  component: PerfectMatchBadge,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A badge component that displays a 'Perfect Match' result with vote count and voter avatars. Features a star icon background, dark blob container with golden gradient border, and displays up to 3 hexagonal avatars of voters. Used to show when a speaker and podcast combination has been nominated and voted on.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    nominationId: {
      control: { type: "text" },
      description: "Nomination ID to fetch vote count (optional)",
    },
    voteCount: {
      control: { type: "number" },
      description: "Vote count (if already available, will override fetched count)",
    },
    avatars: {
      control: { type: "object" },
      description: "Array of avatar data for voters",
    },
    maxAvatars: {
      control: { type: "number", min: 1, max: 5 },
      description: "Maximum number of avatars to display",
    },
    className: {
      control: { type: "text" },
      description: "Additional CSS classes",
    },
  },
  decorators: [
    (Story) => (
      <div className="w-full max-w-md mx-auto p-8 bg-gradient-to-br from-purple-900 to-purple-700 min-h-[400px] flex items-center justify-center">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof PerfectMatchBadge>;

// Mock avatar data
const mockAvatars = [
  {
    src: "https://images.unsplash.com/photo-1491528323818-fdd1faba62cc?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
    alt: "Voter 1",
    name: "John Doe",
  },
  {
    src: "https://images.unsplash.com/photo-1550525811-e5869dd03032?ixlib=rb-1.2.1&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
    alt: "Voter 2",
    name: "Jane Smith",
  },
  {
    src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=2.25&w=256&h=256&q=80",
    alt: "Voter 3",
    name: "Bob Wilson",
  },
];

// Default story
export const Default: Story = {
  args: {
    voteCount: 420,
    avatars: mockAvatars,
    maxAvatars: 3,
  },
};

// With many votes
export const HighVoteCount: Story = {
  args: {
    voteCount: 1250,
    avatars: mockAvatars,
    maxAvatars: 3,
  },
};

// Single vote
export const SingleVote: Story = {
  args: {
    voteCount: 1,
    avatars: [mockAvatars[0]],
    maxAvatars: 3,
  },
};

// No avatars
export const NoAvatars: Story = {
  args: {
    voteCount: 50,
    avatars: [],
    maxAvatars: 3,
  },
};

// Single avatar
export const SingleAvatar: Story = {
  args: {
    voteCount: 25,
    avatars: [mockAvatars[0]],
    maxAvatars: 3,
  },
};

// Two avatars
export const TwoAvatars: Story = {
  args: {
    voteCount: 100,
    avatars: mockAvatars.slice(0, 2),
    maxAvatars: 3,
  },
};

// Loading state (when fetching vote count)
export const Loading: Story = {
  args: {
    nominationId: "test-nomination-id",
    avatars: mockAvatars,
    maxAvatars: 3,
  },
  parameters: {
    docs: {
      description: {
        story:
          "Shows loading state when vote count is being fetched via nominationId. Note: This will show '...' in the vote count text while loading.",
      },
    },
  },
};

