import { render, screen, fireEvent } from '@testing-library/react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { SectionCardReview } from '../SectionCard.Review';
import { SectionCardPromptEditor } from '../SectionCard.PromptEditor';

const root = (ui: React.ReactNode, open = true) => (
  <AccordionPrimitive.Root type="multiple" defaultValue={open ? ['s'] : []}>{ui}</AccordionPrimitive.Root>
);

describe('SectionCardReview', () => {
  it('renders title, add-actions footer, and an error info icon when there are errors', () => {
    render(root(
      <SectionCardReview
        value="s" title="Suggested topics"
        addActions={<button>Add topic</button>}
        errors={['Row 1 · url: Invalid url']}
      >
        <div>rows</div>
      </SectionCardReview>,
    ));
    expect(screen.getByText('Suggested topics')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add topic' })).toBeInTheDocument();
    // The aggregated errors render as a single info icon (hover lists them, click copies).
    expect(screen.getByRole('button', { name: /issue/i })).toBeInTheDocument();
  });
});

describe('SectionCardPromptEditor', () => {
  it('renders the checkbox and fires onCheckedChange; renders Save in the footer', () => {
    const onCheckedChange = jest.fn();
    const onSave = jest.fn();
    render(root(
      <SectionCardPromptEditor
        value="s" title="Why this matters" checked={false} onCheckedChange={onCheckedChange}
        open onToggleOpen={() => {}} onSave={onSave}
      >
        <div>prompt body</div>
      </SectionCardPromptEditor>,
    ));
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(onSave).toHaveBeenCalled();
  });
});
