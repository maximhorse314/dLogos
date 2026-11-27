// components/admin/ui/primitives/__tests__/FullScreenModal.test.tsx
import { render, screen, fireEvent } from '@testing-library/react';
import { FullScreenModal } from '../FullScreenModal';

const steps = [
  { id: 'a', title: 'Configure' },
  { id: 'b', title: 'Review', footer: () => <button>Save</button> },
];

describe('FullScreenModal', () => {
  it('shows the title', () => {
    render(<FullScreenModal open onClose={() => {}} title="Nominee × Podcast">body</FullScreenModal>);
    expect(screen.getByText('Nominee × Podcast')).toBeInTheDocument();
  });

  it('renders the step progress only when there is more than one step', () => {
    const { rerender } = render(
      <FullScreenModal open onClose={() => {}} title="t" steps={steps} currentStepIndex={0}>b</FullScreenModal>,
    );
    expect(screen.getByText('Configure')).toBeInTheDocument();
    expect(screen.getByText('Review')).toBeInTheDocument();

    // single step → no stepper pills, only the title
    rerender(
      <FullScreenModal open onClose={() => {}} title="t" steps={[steps[0]]} currentStepIndex={0}>b</FullScreenModal>,
    );
    expect(screen.queryByText('Configure')).not.toBeInTheDocument();
  });

  it('renders the current step footer (render-fn form)', () => {
    render(
      <FullScreenModal open onClose={() => {}} title="t" steps={steps} currentStepIndex={1}>b</FullScreenModal>,
    );
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('calls onClose from the X button, but not when closeBlocked', () => {
    const onClose = jest.fn();
    const { rerender } = render(
      <FullScreenModal open onClose={onClose} title="t">b</FullScreenModal>,
    );
    fireEvent.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(<FullScreenModal open onClose={onClose} title="t" closeBlocked>b</FullScreenModal>);
    fireEvent.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalledTimes(1); // unchanged
  });
});
