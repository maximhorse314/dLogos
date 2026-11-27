import type { Meta, StoryObj } from "@storybook/nextjs";
import CommentList from "./CommentList";
import { mockComments } from "@/data/mockComments";

const meta: Meta<typeof CommentList> = {
  title: "Molecules/CommentList",
  component: CommentList,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "A list component for displaying multiple comments with optional fade effects. Supports configurable number of faded comments at the bottom of the list for visual hierarchy. Ideal for comment sections and signature displays.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    fadedCommentsCount: {
      control: { type: "number", min: 0, max: 5 },
      description: "Number of comments to fade at the bottom of the list",
    },
    className: {
      control: { type: "text" },
      description: "Additional CSS classes for container styling",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// Default story with all comments
export const Default: Story = {
  args: {},
};

// Limited comments
export const LimitedComments: Story = {
  args: {
    comments: mockComments.slice(0, 3),
  },
};

// Two comments only
export const TwoComments: Story = {
  args: {
    comments: mockComments.slice(0, 2),
  },
};

// Custom styling
export const CustomStyling: Story = {
  args: {
    comments: mockComments.slice(0, 4),
    className: "bg-gray-900 p-6 rounded-xl",
  },
};

// Empty state (no comments)
export const EmptyState: Story = {
  args: {
    comments: [],
  },
};

// Single comment
export const SingleComment: Story = {
  args: {
    comments: mockComments.slice(0, 1),
  },
};

// All comments in a card
export const InCard: Story = {
  render: () => (
    <div className="bg-gray-800 rounded-lg p-6 max-w-2xl">
      <h3 className="text-white text-lg font-semibold mb-4">Recent Comments</h3>
      <CommentList />
    </div>
  ),
};

// Comments with header
export const WithHeader: Story = {
  render: () => (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-white text-lg font-semibold">Community Comments</h3>
        <span className="text-gray-400 text-sm">+729 comments</span>
      </div>
      <CommentList comments={mockComments.slice(0, 3)} />
    </div>
  ),
};

// Faded comments example
export const WithFadedComments: Story = {
  args: {
    comments: mockComments.slice(0, 5),
    fadedCommentsCount: 2,
  },
};

// First comment faded
export const FirstCommentFaded: Story = {
  args: {
    comments: mockComments.slice(0, 3),
    fadedCommentsCount: 1,
  },
};

// Multiple faded comments
export const MultipleFadedComments: Story = {
  args: {
    comments: mockComments.slice(0, 4),
    fadedCommentsCount: 3,
  },
};
