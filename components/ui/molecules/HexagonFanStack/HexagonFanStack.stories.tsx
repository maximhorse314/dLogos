import type { Meta, StoryObj } from "@storybook/nextjs";
import { HexagonFanStack } from "./HexagonFanStack";

const meta: Meta<typeof HexagonFanStack> = {
  title: "Molecules/HexagonFanStack",
  component: HexagonFanStack,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "The house treatment for stacked fans: overlapping teal hexagons, each wearing a thick stroke in the surface colour so overlapped neighbours separate with clean air, with an ink tooltip pill naming the fan and their amount in gold. Every overlapping fan/voter/backer stack in the app renders through this molecule — do not hand-roll another one. The gap stroke reads `--fan-stack-gap` (delphi paper / dark paper); pass `gapColor` when the stack sits on a surface that is not the page, e.g. white on a white card.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    size: { control: { type: "range", min: 20, max: 80, step: 2 } },
    max: { control: { type: "number", min: 1, max: 12 } },
    gapColor: { control: { type: "color" } },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

const fans = [
  { id: 1, name: "Marta Wieland", imageUrl: "https://i.pravatar.cc/96?img=12", amountCents: 15000 },
  { id: 2, name: "Hidden", isPrivate: true, amountCents: 13000 },
  { id: 3, name: "Rita Okafor", imageUrl: "https://i.pravatar.cc/96?img=32", amountCents: 10000 },
  { id: 4, name: "Tomo Ishikawa", imageUrl: "https://i.pravatar.cc/96?img=56", amountCents: 7500 },
  { id: 5, name: "Anders Brandt", imageUrl: "https://i.pravatar.cc/96?img=8", amountCents: 5000 },
  { id: 6, name: "Sara Devine", imageUrl: "https://i.pravatar.cc/96?img=47", amountCents: 2500 },
  { id: 7, name: "Jo Rooney", imageUrl: "https://i.pravatar.cc/96?img=65", amountCents: 1000 },
];

export const Default: Story = {
  args: { fans, size: 50, ariaLabel: "Backers by pledge amount" },
};

/** Votes carry no amount, so the pill is the name alone. */
export const VotersNoAmounts: Story = {
  args: {
    fans: fans.map(({ amountCents, ...fan }) => fan),
    size: 34,
    ariaLabel: "Recent voters",
  },
};

/** Past `max` the rest collapse into a +N chip that keeps the stack rhythm. */
export const WithOverflow: Story = {
  args: { fans, max: 4, size: 34 },
};

/** Everyone counted, nobody named. */
export const PrivateBackers: Story = {
  args: {
    fans: [
      { id: "a", name: "Hidden", isPrivate: true, amountCents: 5000 },
      { id: "b", name: "Hidden", isPrivate: true },
      { id: "c", name: "Ada Lovelace", imageUrl: "https://i.pravatar.cc/96?img=21", amountCents: 2500 },
    ],
    size: 44,
  },
};

/**
 * On a white card the gap MUST be white. The left stack shows the default
 * paper gap failing against white; the right one is correct.
 */
export const OnAWhiteCard: Story = {
  render: (args) => (
    <div className="flex flex-col gap-6 rounded-xl bg-white p-6">
      <HexagonFanStack {...args} />
      <HexagonFanStack {...args} gapColor="#ffffff" />
    </div>
  ),
  args: { fans: fans.slice(0, 5), size: 44 },
};
