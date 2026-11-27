import { render, screen } from '@testing-library/react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { SectionCard } from '../SectionCard';

function wrap(ui: React.ReactNode, open = true) {
  return render(
    <AccordionPrimitive.Root type="multiple" defaultValue={open ? ['s'] : []}>
      {ui}
    </AccordionPrimitive.Root>,
  );
}

describe('SectionCard', () => {
  it('renders header and (when open) subtitle above children', () => {
    wrap(
      <SectionCard value="s" header={<span>Why this matters</span>} subtitle={<span>Sub copy</span>}>
        <div>Item body</div>
      </SectionCard>,
    );
    expect(screen.getByText('Why this matters')).toBeInTheDocument();
    expect(screen.getByText('Sub copy')).toBeInTheDocument();
    expect(screen.getByText('Item body')).toBeInTheDocument();
  });

  it('renders an always-visible subHeader and a sticky footer', () => {
    wrap(
      <SectionCard value="s" header={<span>H</span>} subHeader={<span>Setup row</span>} footer={<button>Add</button>}>
        <div>body</div>
      </SectionCard>,
    );
    expect(screen.getByText('Setup row')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });
});
