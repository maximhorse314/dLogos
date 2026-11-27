// components/admin/ui/primitives/FullScreenModal.stories.tsx
import type { Meta, StoryObj } from '@storybook/nextjs';
import { FullScreenModal } from './FullScreenModal';

const meta: Meta<typeof FullScreenModal> = {
  title: 'Admin/Primitives/FullScreenModal',
  component: FullScreenModal,
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj<typeof FullScreenModal>;

export const SingleStep: Story = {
  args: {
    open: true, onClose: () => {}, title: 'Nominee × Podcast',
    children: <div className="p-10">Single-step body — header shows the title only.</div>,
  },
};

export const MultiStep: Story = {
  args: {
    open: true, onClose: () => {}, title: 'Nominee × Podcast', currentStepIndex: 1,
    steps: [
      { id: 'configure', title: 'Configure' },
      { id: 'seeding', title: 'Seeding' },
      { id: 'review', title: 'Review', footer: { primary: { label: 'Save 3 sections', onClick: () => {} } } },
    ],
    children: <div className="p-10">Review-step body.</div>,
  },
};
