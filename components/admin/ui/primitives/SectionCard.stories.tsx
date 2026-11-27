import type { Meta, StoryObj } from '@storybook/nextjs';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { SectionCard } from './SectionCard';
import { SectionCardReview } from './SectionCard.Review';
import { SectionCardPromptEditor } from './SectionCard.PromptEditor';

const meta: Meta<typeof SectionCard> = {
  title: 'Admin/Primitives/SectionCard',
  component: SectionCard,
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <AccordionPrimitive.Root type="multiple" defaultValue={['s']} className="max-w-2xl p-6 space-y-3">
        <Story />
      </AccordionPrimitive.Root>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof SectionCard>;

export const WithSubtitleAndFooter: Story = {
  args: {
    value: 's',
    header: <div className="px-4 py-3 font-medium">Why this matters</div>,
    subtitle: <span className="text-sm text-muted-foreground">A short section description.</span>,
    footer: <div className="px-4 py-2 text-sm">Footer action row</div>,
    children: <div className="px-4 py-3">Section items go here.</div>,
  },
};

// --- SectionCard.Review variant ---

export const ReviewVariant: StoryObj = {
  tags: ['autodocs'],
  render: () => (
    <AccordionPrimitive.Root type="multiple" defaultValue={['s']} className="max-w-2xl p-6 space-y-3">
      <SectionCardReview
        value="s"
        title="Suggested topics"
        status={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[11px] font-medium">
            saved · 1.2 s
          </span>
        }
        addActions={<button className="text-xs border rounded px-2 py-1">+ Add topic</button>}
        footerRight={<span className="text-xs text-muted-foreground">Post as @dlogosxyz</span>}
      >
        <div className="p-6 text-sm text-muted-foreground">Review rows go here.</div>
      </SectionCardReview>
    </AccordionPrimitive.Root>
  ),
};

export const ReviewVariantWithError: StoryObj = {
  tags: ['autodocs'],
  render: () => (
    <AccordionPrimitive.Root type="multiple" defaultValue={['s']} className="max-w-2xl p-6 space-y-3">
      <SectionCardReview
        value="s"
        title="Suggested topics"
        copyError={{
          onCopy: () => alert('copied'),
          message: 'Generation failed — timeout',
        }}
        disabled
      >
        <div className="p-6 text-sm text-muted-foreground">No body (generation failed).</div>
      </SectionCardReview>
    </AccordionPrimitive.Root>
  ),
};

// --- SectionCard.PromptEditor variant ---

export const PromptEditorVariant: StoryObj = {
  tags: ['autodocs'],
  render: () => (
    <AccordionPrimitive.Root type="multiple" defaultValue={['s']} className="max-w-2xl p-6 space-y-3">
      <SectionCardPromptEditor
        value="s"
        title="Why this matters"
        checked
        onCheckedChange={() => {}}
        status={
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-medium">
            saved
          </span>
        }
        open
        onToggleOpen={() => {}}
        onSave={() => alert('save')}
        onCancel={() => {}}
      >
        <div className="p-6 text-sm text-muted-foreground">Provider tabs + prompt textarea go here.</div>
      </SectionCardPromptEditor>
    </AccordionPrimitive.Root>
  ),
};
