import type { Meta, StoryObj } from "@storybook/nextjs";
import Comment from "./Comment";
import { mockComments } from "@/data/mockComments";

const meta: Meta<typeof Comment> = {
  title: "Molecules/Comment",
  component: Comment,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component: "A comment component displaying user feedback with avatar, name, timestamp, and content. Supports like functionality, featured status indicators, and responsive layouts. Perfect for petition signatures, feedback, and user-generated content.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    comment: {
      control: { type: "object" },
      description: "Comment data object with user info, content, and metadata",
    },
    className: {
      control: { type: "text" },
      description: "Additional CSS classes for styling",
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// Default story with first comment
export const Default: Story = {
  args: {
    comment: mockComments[0],
  },
};

// Comment with mentions
export const WithMentions: Story = {
  args: {
    comment: mockComments[1],
  },
};

// Comment without mentions
export const WithoutMentions: Story = {
  args: {
    comment: {
      id: "6",
      author: {
        name: "John Doe",
        handle: "@johndoe",
        image: "/faces/john.jpg",
        profileUrl: "/profile/johndoe"
      },
      content: "This is a simple comment without any mentions.",
      timestamp: "Sep 17",
    },
  },
};

// All comments showcase
export const AllComments: Story = {
  render: () => (
    <div className="space-y-4 max-w-2xl">
      {mockComments.map((comment) => (
        <Comment key={comment.id} comment={comment} />
      ))}
    </div>
  ),
};

// Custom styling
export const CustomStyling: Story = {
  args: {
    comment: mockComments[0],
    className: "bg-gray-800 p-4 rounded-lg",
  },
};
