import type { Meta, StoryObj } from "@storybook/nextjs";
import Text from "./Text";

const meta: Meta<typeof Text> = {
  title: "Atoms/Text",
  component: Text,
  args: {
    children: "The quick brown fox jumps over the lazy dog",
  },
  parameters: {
    layout: "padded",
  },
};

export default meta;

type Story = StoryObj<typeof Text>;

export const Variants: Story = {
  render: () => (
    <div className="space-y-3">
      <Text variant="h1" className="text-dld-white/80">Heading 1</Text>
      <Text variant="h2" className="text-dld-white/80">Heading 2</Text>
      <Text variant="h3" className="text-dld-white/80">Heading 3</Text>
      <Text variant="h4" className="text-dld-white/80">Heading 4</Text>
      <Text variant="h5" className="text-dld-white/80">Heading 5</Text>
      <Text variant="h6" className="text-dld-white/80">Heading 6</Text>
      <Text variant="subheadline" className="text-dld-white/80">Subheadline</Text>
      <Text variant="bodyL" className="text-dld-white/80">Body L</Text>
      <Text variant="bodyM" className="text-dld-white/80">Body M</Text>
      <Text variant="bodyS" className="text-dld-white/80">Body S</Text>
      <Text variant="caption" className="text-dld-white/80">Caption</Text>
    </div>
  ),
};


