# Admin Modal Primitives (Phase B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extract two lazy, admin-only UI primitives (`FullScreenModal` with a headless stepper, and `SectionCard` with a headless core + thin variant wrappers) from the existing seeding modal, then recompose the seeding modal onto them with **zero visible behavior change**.

**Architecture:** Build the two primitives additively in their final home (`components/admin/ui/primitives/`), recompose `SeedingModal` + its Configure/Review steps onto them while keeping the existing `useSeedingFlow`/e2e tests green, then do the module reorg (file moves + delete the old shells + repoint imports) as a separate commit. Nothing new enters the client bundle — the modal stays behind the existing `dynamic(..., { ssr:false })` boundary.

**Tech Stack:** Next.js (Pages Router) + TypeScript, Radix UI (`@radix-ui/react-accordion`, Dialog, Tooltip), TailwindCSS, jest 30 + `@testing-library/react` 16, Storybook 9 (`@storybook/nextjs`).

## Global Constraints

- **Zero visible behavior change.** Same steps, cards, footers, close-blocking, and save-then-reload. The existing `useSeedingFlow`/`seedingFlow.e2e` tests must pass unchanged (except import-path updates in Task 6).
- **`next lint` (ESLint) must pass** — `next build` runs ESLint and fails on a disable-directive for an unregistered rule; `tsc`/jest miss it. Run `npx eslint .` on touched files.
- **`npx tsc --noEmit` must stay green.**
- **Admin primitives stay admin-only and lazy.** Only reachable via the `dynamic(..., { ssr:false })` import in `components/admin/AdminEditButton.tsx`. Do not import them from client/page components.
- **No ops-runner, schema, migration, or `@/`-shared contract changes** (`schemas/*`, `constants/seedSectionRegistry.ts`, `constants/ai_prompt_registry.ts` stay put).
- **Preserve sticky/overflow chrome verbatim** when extracting (`[overflow:clip] isolate`, `sticky top-0/bottom-0 z-20 bg-card`, the Dialog event-bubbling guards). These are load-bearing; copy the exact class strings.
- Storybook stories: `tags: ["autodocs"]`, titles under `Admin/Primitives/*`, mock data only.

**Source files to extract from (read these first):**
- `components/admin/manage/shell/AdminFullScreenShell.tsx` (→ `FullScreenModal`)
- `components/admin/manage/shell/StickyAccordionItem.tsx` (→ `SectionCard` core)
- `components/admin/manage/SeedingModal/SeedingModal.tsx` (step pills + per-step footer to lift out)
- `components/admin/manage/SeedingModal/steps/ConfigureStep.tsx`, `steps/ReviewStep.tsx` (variant call sites)

---

### Task 1: `FullScreenModal` primitive (shell + headless stepper)

**Files:**
- Create: `components/admin/ui/primitives/FullScreenModal.tsx`
- Test: `components/admin/ui/primitives/__tests__/FullScreenModal.test.tsx`
- Create: `components/admin/ui/primitives/FullScreenModal.stories.tsx`

**Interfaces:**
- Produces:
  ```ts
  export interface FooterButton {
    label: React.ReactNode;
    onClick: () => void;
    disabled?: boolean;
    title?: string;
    variant?: 'default' | 'ghost' | 'outline';
  }
  export interface FooterDescriptor {
    secondary?: FooterButton;   // left
    status?: React.ReactNode;   // center
    primary?: FooterButton;     // right
  }
  export interface StepNav {
    index: number; total: number;
    next(): void; back(): void; goTo(i: number): void;
  }
  export interface FullScreenModalStep {
    id: string;
    title: string;
    canAdvance?: boolean;
    footer?: FooterDescriptor | ((nav: StepNav) => React.ReactNode);
  }
  export interface FullScreenModalProps {
    open: boolean;
    onClose: () => void;
    title: React.ReactNode;
    closeBlocked?: boolean;
    closeBlockedMessage?: string;
    steps?: FullScreenModalStep[];
    currentStepIndex?: number;     // default 0; controlled
    onStepChange?: (i: number) => void;
    children: React.ReactNode;     // current step body
  }
  export function FullScreenModal(props: FullScreenModalProps): JSX.Element;
  ```

- [ ] **Step 1: Write the failing test**

```tsx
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- components/admin/ui/primitives/__tests__/FullScreenModal.test.tsx`
Expected: FAIL — cannot find module `../FullScreenModal`.

- [ ] **Step 3: Write the implementation**

Create `components/admin/ui/primitives/FullScreenModal.tsx`. Start from `AdminFullScreenShell.tsx` and **copy verbatim**: the `Dialog`/`DialogContent` element with all its `className` and the event-bubbling guards (`onPointerDown/Move`, `onMouseDown/Move`, `onClick`, `onFocus/Blur` `stopPropagation`), the `onEscapeKeyDown`/`onPointerDownOutside`/`onInteractOutside` close-blocking, the header band, and the close button + tooltip (`AdminFullScreenShell.tsx:82-176`). Then add the stepper. Full file:

```tsx
'use client';
// components/admin/ui/primitives/FullScreenModal.tsx
//
// Generic full-screen admin modal: the AdminFullScreenShell chrome plus an
// optional headless, controlled stepper. Single-step (or no steps) shows the
// title only; multi-step renders step-progress pills in the header. The footer
// is the current step's `footer` (a descriptor or a render-fn). Body is the
// caller-rendered current-step content.

import React from 'react';
import { X, Check } from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';

export interface FooterButton {
  label: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  variant?: 'default' | 'ghost' | 'outline';
}
export interface FooterDescriptor {
  secondary?: FooterButton;
  status?: React.ReactNode;
  primary?: FooterButton;
}
export interface StepNav {
  index: number; total: number;
  next(): void; back(): void; goTo(i: number): void;
}
export interface FullScreenModalStep {
  id: string;
  title: string;
  canAdvance?: boolean;
  footer?: FooterDescriptor | ((nav: StepNav) => React.ReactNode);
}
export interface FullScreenModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  closeBlocked?: boolean;
  closeBlockedMessage?: string;
  steps?: FullScreenModalStep[];
  currentStepIndex?: number;
  onStepChange?: (i: number) => void;
  children: React.ReactNode;
}

function StepProgress({ steps, current }: { steps: FullScreenModalStep[]; current: number }) {
  return (
    <div className="hidden sm:flex items-center gap-3 text-xs font-normal">
      {steps.map((s, i) => {
        const isDone = i < current;
        const isActive = i === current;
        const pillCls = isActive
          ? 'bg-foreground text-background px-3 py-1.5 rounded-full'
          : isDone
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-muted-foreground/60';
        const numCls = isActive
          ? 'bg-background/20'
          : isDone
            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
            : 'border border-muted-foreground/30';
        return (
          <React.Fragment key={s.id}>
            <div className={`flex items-center gap-2 transition-colors ${pillCls}`}>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold ${numCls}`}>
                {isDone ? <Check className="w-3 h-3" strokeWidth={3} /> : i + 1}
              </span>
              <span className="font-medium">{s.title}</span>
            </div>
            {i < steps.length - 1 && (
              <span className={`h-px w-8 ${isDone ? 'bg-emerald-500/40' : 'bg-border'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function StandardFooter({ d }: { d: FooterDescriptor }) {
  const render = (b: FooterButton) => (
    <Button variant={b.variant ?? 'default'} onClick={b.onClick} disabled={b.disabled} title={b.title}>
      {b.label}
    </Button>
  );
  return (
    <div className="max-w-5xl mx-auto w-full px-6 py-4 flex items-center justify-between gap-3">
      {d.secondary ? render(d.secondary) : <span />}
      {d.status}
      {d.primary ? render(d.primary) : <span />}
    </div>
  );
}

export function FullScreenModal({
  open, onClose, title,
  closeBlocked = false,
  closeBlockedMessage = 'Action in progress — cannot close',
  steps, currentStepIndex = 0, onStepChange, children,
}: FullScreenModalProps) {
  const multiStep = (steps?.length ?? 0) > 1;
  const current = steps?.[currentStepIndex];
  const nav: StepNav = {
    index: currentStepIndex,
    total: steps?.length ?? 0,
    next: () => onStepChange?.(Math.min(currentStepIndex + 1, (steps?.length ?? 1) - 1)),
    back: () => onStepChange?.(Math.max(currentStepIndex - 1, 0)),
    goTo: (i) => onStepChange?.(i),
  };
  const footerNode = current?.footer
    ? (typeof current.footer === 'function'
        ? current.footer(nav)
        : <StandardFooter d={current.footer} />)
    : null;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) return; if (closeBlocked) return; onClose(); }}>
      <DialogContent
        closeButtonClassName="hidden"
        onPointerDown={(ev) => ev.stopPropagation()}
        onPointerMove={(ev) => ev.stopPropagation()}
        onMouseDown={(ev) => ev.stopPropagation()}
        onMouseMove={(ev) => ev.stopPropagation()}
        onClick={(ev) => ev.stopPropagation()}
        onFocus={(ev) => ev.stopPropagation()}
        onBlur={(ev) => ev.stopPropagation()}
        onEscapeKeyDown={(ev) => { if (closeBlocked) ev.preventDefault(); }}
        onPointerDownOutside={(ev) => { if (closeBlocked) ev.preventDefault(); }}
        onInteractOutside={(ev) => { if (closeBlocked) ev.preventDefault(); }}
        className="left-0 top-0 translate-x-0 translate-y-0 w-screen h-screen max-w-none max-h-none rounded-none border-0 p-0 flex flex-col overflow-hidden bg-muted/30 dark:bg-background gap-0"
      >
        <DialogHeader className="relative border-b bg-background/80 backdrop-blur-sm shrink-0 space-y-0">
          <div className="max-w-5xl mx-auto w-full px-6 py-5 pr-20 sm:pr-24">
            <DialogTitle className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2 text-base font-semibold min-w-0">
                {typeof title === 'string' ? <span className="truncate">{title}</span> : title}
              </span>
              {multiStep && steps && <StepProgress steps={steps} current={currentStepIndex} />}
            </DialogTitle>
          </div>
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => { if (closeBlocked) return; onClose(); }}
                  className="absolute right-4 sm:right-6 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-accent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[disabled=true]:opacity-30 data-[disabled=true]:cursor-not-allowed data-[disabled=true]:hover:bg-transparent data-[disabled=true]:hover:text-muted-foreground"
                  aria-label="Close"
                  data-disabled={closeBlocked || undefined}
                >
                  <X className="w-5 h-5" strokeWidth={2.25} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={6}>
                {closeBlocked ? closeBlockedMessage : 'Close'}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </DialogHeader>

        <div className="flex-1 min-h-0 flex flex-col">{children}</div>

        {footerNode && (
          <div className="border-t bg-background/80 backdrop-blur-sm shrink-0">{footerNode}</div>
        )}
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- components/admin/ui/primitives/__tests__/FullScreenModal.test.tsx`
Expected: PASS (4 tests).

- [ ] **Step 5: Add the Storybook story**

```tsx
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
```

- [ ] **Step 6: Typecheck + lint + commit**

Run: `npx tsc --noEmit && npx eslint components/admin/ui/primitives/`
Expected: no errors.

```bash
git add components/admin/ui/primitives/FullScreenModal.tsx components/admin/ui/primitives/FullScreenModal.stories.tsx components/admin/ui/primitives/__tests__/FullScreenModal.test.tsx
git commit -m "feat(admin-ui): add FullScreenModal primitive with headless stepper"
```

---

### Task 2: `SectionCard` headless core

**Files:**
- Create: `components/admin/ui/primitives/SectionCard.tsx`
- Test: `components/admin/ui/primitives/__tests__/SectionCard.test.tsx`
- Create: `components/admin/ui/primitives/SectionCard.stories.tsx`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces:
  ```ts
  export interface SectionCardProps {
    value: string;
    header: React.ReactNode;       // sticky top row
    subHeader?: React.ReactNode;   // always-visible row below header
    subtitle?: React.ReactNode;    // first child INSIDE collapsible body, above children
    footer?: React.ReactNode;      // sticky bottom row
    collapsible?: boolean;         // default true
    disabled?: boolean;            // default false (non-expandable)
    className?: string;
    headerClassName?: string;
    contentClassName?: string;
    children: React.ReactNode;
  }
  export function SectionCard(props: SectionCardProps): JSX.Element;
  ```
  Note: `editableTitle`/`editableSubtitle`/empty-state/poll/copy-error are **not** added in Task 2 — they belong to the variant wrappers (Task 3) and Phases C/D. The core only adds the `subtitle` slot beyond today's `StickyAccordionItem`.

- [ ] **Step 1: Write the failing test**

```tsx
// components/admin/ui/primitives/__tests__/SectionCard.test.tsx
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- components/admin/ui/primitives/__tests__/SectionCard.test.tsx`
Expected: FAIL — cannot find module `../SectionCard`.

- [ ] **Step 3: Write the implementation**

Copy `StickyAccordionItem.tsx` verbatim into `SectionCard.tsx` (preserve every class string — `[overflow:clip] isolate`, `sticky top-0/bottom-0 z-20 bg-card border-b/t`, the `data-accordion-value`, the footer wrapper, the `collapsible`/`disabled` branches). Rename the export to `SectionCard`/`SectionCardProps`, and add the `subtitle` slot as the **first child inside the body** (above `children`):

```tsx
'use client';
// components/admin/ui/primitives/SectionCard.tsx
// Headless accordion section-card. Extracted verbatim from StickyAccordionItem
// (sticky header/footer mechanics unchanged) plus a `subtitle` slot rendered as
// the first child inside the collapsible body, above `children`.

import React from 'react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { cn } from '@/utils/utils';

export interface SectionCardProps {
  value: string;
  className?: string;
  headerClassName?: string;
  contentClassName?: string;
  header: React.ReactNode;
  subHeader?: React.ReactNode;
  subtitle?: React.ReactNode;
  footer?: React.ReactNode;
  collapsible?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}

export function SectionCard({
  value, className, headerClassName, contentClassName,
  header, subHeader, subtitle, footer,
  collapsible = true, disabled = false, children,
}: SectionCardProps) {
  const bodyInner = (
    <>
      {subtitle && <div className="px-1 pb-2">{subtitle}</div>}
      {children}
    </>
  );
  const body = footer ? (
    <>
      {bodyInner}
      <div className={cn('sticky bottom-0 z-20 bg-card border-t')}>{footer}</div>
    </>
  ) : (
    bodyInner
  );

  return (
    <AccordionPrimitive.Item
      value={value}
      disabled={disabled}
      data-accordion-value={value}
      className={cn('border rounded-xl bg-card shadow-sm [overflow:clip] isolate', className)}
    >
      <div className={cn('sticky top-0 z-20 bg-card border-b', headerClassName)}>{header}</div>
      {subHeader && <div className="border-b">{subHeader}</div>}
      {collapsible ? (
        <AccordionPrimitive.Content
          className={cn(
            'data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down [overflow:clip]',
            contentClassName,
          )}
        >
          {body}
        </AccordionPrimitive.Content>
      ) : (
        <div className={cn(contentClassName)}>{body}</div>
      )}
    </AccordionPrimitive.Item>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- components/admin/ui/primitives/__tests__/SectionCard.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Add the Storybook story**

```tsx
// components/admin/ui/primitives/SectionCard.stories.tsx
import type { Meta, StoryObj } from '@storybook/nextjs';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { SectionCard } from './SectionCard';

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
```

- [ ] **Step 6: Typecheck + lint + commit**

Run: `npx tsc --noEmit && npx eslint components/admin/ui/primitives/`
```bash
git add components/admin/ui/primitives/SectionCard.tsx components/admin/ui/primitives/SectionCard.stories.tsx components/admin/ui/primitives/__tests__/SectionCard.test.tsx
git commit -m "feat(admin-ui): add SectionCard headless core with subtitle slot"
```

---

### Task 3: `SectionCard.Review` + `SectionCard.PromptEditor` variant wrappers

These are **thin** wrappers: they set the header-control pattern and the footer, and accept the section body as `children`. Domain content (provider tabs, the specific review component) stays in the seeding step — it is passed in, not embedded here.

**Files:**
- Create: `components/admin/ui/primitives/SectionCard.Review.tsx`
- Create: `components/admin/ui/primitives/SectionCard.PromptEditor.tsx`
- Test: `components/admin/ui/primitives/__tests__/SectionCardVariants.test.tsx`
- Modify: `components/admin/ui/primitives/SectionCard.stories.tsx` (add variant stories)

**Interfaces:**
- Consumes: `SectionCard`, `SectionCardProps` (Task 2).
- Produces:
  ```ts
  // SectionCard.Review.tsx
  export interface SectionCardReviewProps {
    value: string;
    title: React.ReactNode;          // header label
    status?: React.ReactNode;        // right-of-title pills (elapsed/saved)
    copyError?: { onCopy: () => void; message: React.ReactNode } | null; // error pill + copy
    addActions?: React.ReactNode;    // footer left slot (add-row buttons)
    footerRight?: React.ReactNode;   // footer right slot (e.g. post-as toggle)
    disabled?: boolean;              // generation failed → non-expandable
    children: React.ReactNode;       // the review component
  }
  export function SectionCardReview(props: SectionCardReviewProps): JSX.Element;

  // SectionCard.PromptEditor.tsx
  export interface SectionCardPromptEditorProps {
    value: string;
    title: React.ReactNode;
    checked: boolean;                // section-selected checkbox
    onCheckedChange: (v: boolean) => void;
    status?: React.ReactNode;        // "saved" pill
    open: boolean;                   // editor expanded?
    onToggleOpen: () => void;        // pencil trigger
    subHeader?: React.ReactNode;     // setup inputs (episode picker)
    onSave?: () => void;             // footer Save
    onCancel?: () => void;
    saving?: boolean;
    children: React.ReactNode;       // provider tabs + prompt textarea (passed in)
  }
  export function SectionCardPromptEditor(props: SectionCardPromptEditorProps): JSX.Element;
  ```
  These mirror exactly what `ReviewStep`/`ConfigureStep` render today (header pills, copy-error pill, footer add-actions, checkbox + pencil + Save). When Task 5 recomposes those steps, the JSX moves into these wrappers unchanged.

- [ ] **Step 1: Write the failing test**

```tsx
// components/admin/ui/primitives/__tests__/SectionCardVariants.test.tsx
import { render, screen, fireEvent } from '@testing-library/react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { SectionCardReview } from '../SectionCard.Review';
import { SectionCardPromptEditor } from '../SectionCard.PromptEditor';

const root = (ui: React.ReactNode, open = true) => (
  <AccordionPrimitive.Root type="multiple" defaultValue={open ? ['s'] : []}>{ui}</AccordionPrimitive.Root>
);

describe('SectionCardReview', () => {
  it('renders title, add-actions footer, and a copy-error pill', () => {
    const onCopy = jest.fn();
    render(root(
      <SectionCardReview
        value="s" title="Suggested topics"
        addActions={<button>Add topic</button>}
        copyError={{ onCopy, message: 'generation failed' }}
      >
        <div>rows</div>
      </SectionCardReview>,
    ));
    expect(screen.getByText('Suggested topics')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add topic' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /copy/i }));
    expect(onCopy).toHaveBeenCalled();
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- components/admin/ui/primitives/__tests__/SectionCardVariants.test.tsx`
Expected: FAIL — cannot find the two modules.

- [ ] **Step 3: Implement `SectionCard.Review.tsx`**

```tsx
'use client';
// components/admin/ui/primitives/SectionCard.Review.tsx
import React from 'react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { ChevronDown, Copy } from 'lucide-react';
import { SectionCard } from './SectionCard';

export interface SectionCardReviewProps {
  value: string;
  title: React.ReactNode;
  status?: React.ReactNode;
  copyError?: { onCopy: () => void; message: React.ReactNode } | null;
  addActions?: React.ReactNode;
  footerRight?: React.ReactNode;
  disabled?: boolean;
  children: React.ReactNode;
}

export function SectionCardReview({
  value, title, status, copyError, addActions, footerRight, disabled = false, children,
}: SectionCardReviewProps) {
  const header = (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        disabled={disabled}
        className="group flex flex-1 items-center justify-between gap-3 px-4 py-3 text-left disabled:cursor-not-allowed"
      >
        <span className="flex items-center gap-2 font-medium min-w-0">
          <ChevronDown className="w-4 h-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
          <span className="truncate">{title}</span>
        </span>
        <span className="flex items-center gap-2">
          {status}
          {copyError && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/10 px-2.5 py-1 text-xs text-destructive">
              {copyError.message}
              <button
                type="button"
                aria-label="Copy error"
                onClick={(e) => { e.stopPropagation(); copyError.onCopy(); }}
                className="inline-flex"
              >
                <Copy className="w-3 h-3" />
              </button>
            </span>
          )}
        </span>
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  );

  const footer = (addActions || footerRight) ? (
    <div className="flex items-center justify-between gap-3 px-4 py-2">
      <span className="flex items-center gap-2">{addActions}</span>
      <span className="flex items-center gap-2">{footerRight}</span>
    </div>
  ) : undefined;

  return (
    <SectionCard value={value} disabled={disabled} header={header} footer={footer}>
      {children}
    </SectionCard>
  );
}
```

- [ ] **Step 4: Implement `SectionCard.PromptEditor.tsx`**

```tsx
'use client';
// components/admin/ui/primitives/SectionCard.PromptEditor.tsx
import React from 'react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { SectionCard } from './SectionCard';

export interface SectionCardPromptEditorProps {
  value: string;
  title: React.ReactNode;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  status?: React.ReactNode;
  open: boolean;
  onToggleOpen: () => void;
  subHeader?: React.ReactNode;
  onSave?: () => void;
  onCancel?: () => void;
  saving?: boolean;
  children: React.ReactNode;
}

export function SectionCardPromptEditor({
  value, title, checked, onCheckedChange, status,
  open, onToggleOpen, subHeader, onSave, onCancel, saving = false, children,
}: SectionCardPromptEditorProps) {
  const header = (
    <AccordionPrimitive.Header className="flex">
      <div className="flex flex-1 items-center justify-between gap-3 px-4 py-3">
        <label className="flex items-center gap-2 font-medium min-w-0" onClick={(e) => e.stopPropagation()}>
          <Checkbox checked={checked} onCheckedChange={(v) => onCheckedChange(Boolean(v))} />
          <span className="truncate">{title}</span>
        </label>
        <span className="flex items-center gap-2">
          {status}
          <AccordionPrimitive.Trigger asChild>
            <button type="button" aria-label="Edit prompt" onClick={onToggleOpen} className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent">
              <Pencil className="w-4 h-4" />
            </button>
          </AccordionPrimitive.Trigger>
        </span>
      </div>
    </AccordionPrimitive.Header>
  );

  const footer = onSave ? (
    <div className="flex items-center justify-end gap-2 px-4 py-2">
      {onCancel && <Button variant="ghost" onClick={onCancel} disabled={saving}>Cancel</Button>}
      <Button onClick={onSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
    </div>
  ) : undefined;

  return (
    <SectionCard value={value} header={header} subHeader={subHeader} footer={footer}>
      {children}
    </SectionCard>
  );
}
```

Note: confirm the import paths/casing for `Checkbox` (`@/components/ui/checkbox`) by checking how `ConfigureStep.tsx` imports it today; match it exactly.

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm test -- components/admin/ui/primitives/__tests__/SectionCardVariants.test.tsx`
Expected: PASS.

- [ ] **Step 6: Add variant stories, typecheck, lint, commit**

Add `Review` and `PromptEditor` stories to `SectionCard.stories.tsx` (mock props, `open: true`). Then:

Run: `npx tsc --noEmit && npx eslint components/admin/ui/primitives/`
```bash
git add components/admin/ui/primitives/
git commit -m "feat(admin-ui): add SectionCard.Review and SectionCard.PromptEditor variant wrappers"
```

---

### Task 4: Recompose `SeedingModal` onto `FullScreenModal`

Replace the hand-rolled `headerRight` step pills + per-step footer `switch` in `SeedingModal.tsx` with a `steps[]` array passed to `FullScreenModal`. The per-step footers become render-fns reproducing today's exact JSX, so behavior is identical.

**Files:**
- Modify: `components/admin/manage/SeedingModal/SeedingModal.tsx`
- Test (must stay green): `components/admin/manage/SeedingModal/__tests__/seedingFlow.e2e.test.tsx`, `__tests__/useSeedingFlow.test.tsx`, `__tests__/useSeedingFlow.prompts.test.tsx`

**Interfaces:**
- Consumes: `FullScreenModal`, `FullScreenModalStep` (Task 1); `useSeedingFlow` (unchanged).

- [ ] **Step 1: Establish the parity baseline**

Run: `npm test -- components/admin/manage/SeedingModal/__tests__/`
Expected: PASS (record the count — this is the parity guard for Steps after).

- [ ] **Step 2: Rewrite `SeedingModal.tsx` to use `FullScreenModal`**

Keep `titleNode` exactly as-is. Map the existing `step` (1-based) to `currentStepIndex = step - 1`. Build three steps whose `footer` render-fns are the existing per-step footer JSX (lifted verbatim from `SeedingModal.tsx:89-172` — the step-1 Cancel/Generate row, the step-2 "Generating…" status, and the step-3 save/closed/all-failed variants). Pass `onStepChange` as a no-op or wire to `flow` if it exposes a setter (the flow drives steps internally today, so a no-op is fine — keep using the flow's own transitions). Replace the `AdminFullScreenShell` element with `FullScreenModal`, keeping the `ScrollArea` body verbatim.

Reference the exact footer JSX in `SeedingModal.tsx:89-172` and the step indicator `:52-83` (now provided by the primitive — delete the local copy).

- [ ] **Step 3: Run the parity tests**

Run: `npm test -- components/admin/manage/SeedingModal/__tests__/`
Expected: PASS — same count as Step 1.

- [ ] **Step 4: Manual parity smoke (Storybook or app)**

Verify in the app: open "Seed with AI" on a nomination → Configure shows the 3 pills + Generate footer → Generate → Review shows Save footer; close-blocking still works mid-generate. No visual diff vs. before.

- [ ] **Step 5: Typecheck, lint, commit**

Run: `npx tsc --noEmit && npx eslint components/admin/manage/SeedingModal/`
```bash
git add components/admin/manage/SeedingModal/SeedingModal.tsx
git commit -m "refactor(seeding): recompose SeedingModal onto FullScreenModal primitive"
```

---

### Task 5: Recompose `ConfigureStep` + `ReviewStep` onto the `SectionCard` variants

Swap the `StickyAccordionItem` usage in the two steps for `SectionCardPromptEditor` (Configure) and `SectionCardReview` (Review). The domain bodies (provider tabs / prompt textarea; the review component) are passed as `children` unchanged.

**Files:**
- Modify: `components/admin/manage/SeedingModal/steps/ConfigureStep.tsx`
- Modify: `components/admin/manage/SeedingModal/steps/ReviewStep.tsx`
- Test (must stay green): the `__tests__/` suite from Task 4.

**Interfaces:**
- Consumes: `SectionCardReview`, `SectionCardPromptEditor` (Task 3).

- [ ] **Step 1: Recompose `ConfigureStep.tsx`**

Replace each `StickyAccordionItem` with `SectionCardPromptEditor`, mapping today's header (checkbox + label + saved pill + pencil), the `subHeader` setup inputs, the provider tab-strip + prompt textarea (now `children`), and the Cancel/Save footer to the wrapper props (`checked`, `onCheckedChange`, `status`, `open`, `onToggleOpen`, `subHeader`, `onSave`, `onCancel`, `saving`). Keep all `useSeedingFlow` wiring identical.

- [ ] **Step 2: Recompose `ReviewStep.tsx`**

Replace each `StickyAccordionItem` with `SectionCardReview`, mapping the header label + status pills (`status`), the unified error pill + copy button (`copyError`), the footer add-actions (`addActions`) and the post-as-dlogos toggle (`footerRight`), and the `disabled={generateFailed}` non-expandable behavior. The review component stays the `children`.

- [ ] **Step 3: Run the parity tests**

Run: `npm test -- components/admin/manage/SeedingModal/__tests__/`
Expected: PASS — same count as Task 4 Step 1.

- [ ] **Step 4: Manual parity smoke**

Re-run the app flow: confirm Configure cards (checkbox/pencil/provider tabs/Save) and Review cards (status pills, error pill + copy, add-row footer, post-as toggle, failed-section non-expandable) are visually and behaviorally identical.

- [ ] **Step 5: Typecheck, lint, commit**

Run: `npx tsc --noEmit && npx eslint components/admin/manage/SeedingModal/`
```bash
git add components/admin/manage/SeedingModal/steps/
git commit -m "refactor(seeding): recompose Configure/Review steps onto SectionCard variants"
```

---

### Task 6: Module reorg (file moves + delete old shells + repoint imports)

Pure mechanical move + import rewrites, as its own commit (so review can separate "move" from "behavior-shaped change"). After this task `components/admin/manage/shell/` is gone and the old paths no longer exist.

**Files:**
- Move: `components/admin/manage/SeedingModal/*` → `components/admin/seeding/*` (incl. `__tests__/`, `steps/`, `seedClient.ts`, `_presentational.tsx`, `useSeedingFlow.ts`).
- Move: `components/admin/manage/SeedingModal/sectionAdapters.ts` → `components/admin/sections/sectionAdapters.ts`.
- Move: `components/admin/manage/reviews/*` → `components/admin/ui/shared/*`.
- Move: `components/admin/manage/registry/*` → `components/admin/sections/registry/*`.
- Delete: `components/admin/manage/shell/AdminFullScreenShell.tsx`, `components/admin/manage/shell/StickyAccordionItem.tsx`.
- Modify: `components/admin/AdminEditButton.tsx:41-42` — repoint `dynamic(() => import("@/components/admin/manage/SeedingModal/SeedingModal")...)` → `"@/components/admin/seeding/SeedingModal"`.

- [ ] **Step 1: Move files with git**

```bash
cd "$(git rev-parse --show-toplevel)"
mkdir -p components/admin/seeding components/admin/sections components/admin/ui/shared
git mv components/admin/manage/SeedingModal/sectionAdapters.ts components/admin/sections/sectionAdapters.ts
git mv components/admin/manage/SeedingModal/* components/admin/seeding/
git mv components/admin/manage/reviews/* components/admin/ui/shared/
git mv components/admin/manage/registry/* components/admin/sections/registry/
git rm components/admin/manage/shell/AdminFullScreenShell.tsx components/admin/manage/shell/StickyAccordionItem.tsx
```

- [ ] **Step 2: Repoint all imports**

Update every import of the moved modules and the deleted shells. Find them:

```bash
grep -rln "manage/SeedingModal\|manage/reviews\|manage/registry\|manage/shell/AdminFullScreenShell\|manage/shell/StickyAccordionItem" components pages hooks lib constants
```

Rewrite to the new paths: `seeding/…`, `ui/shared/…`, `sections/registry/…`, `sections/sectionAdapters`, and replace any remaining `AdminFullScreenShell`/`StickyAccordionItem` imports with the new primitives (there should be none left after Tasks 4–5; the only consumers were the seeding modal). Repoint `AdminEditButton.tsx`'s `dynamic()` import.

- [ ] **Step 3: Typecheck + full test + lint**

Run: `npx tsc --noEmit && npm test -- components/admin/seeding/__tests__/ && npx eslint .`
Expected: no errors; the moved seeding test suite passes from its new location.

- [ ] **Step 4: Verify no dangling references**

```bash
grep -rln "manage/SeedingModal\|manage/reviews\|manage/registry\|manage/shell" components pages hooks lib constants || echo "clean"
```
Expected: `clean`.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "refactor(admin): relocate seeding/reviews/registry to ui/primitives, ui/shared, sections, seeding"
```

---

### Task 7: Docs — tech-debt + architecture

**Files:**
- Modify: `docs/tech-debt.md` (the two parked entries)
- Modify: `docs/features/admin-ops/architecture.md`

- [ ] **Step 1: Update the two parked tech-debt entries**

In `docs/tech-debt.md`, mark the "Accordion container card — extract a reusable primitive (+ variants)" and "Manage-mode modal primitive" entries as **delivered by Phase B**, pointing at `components/admin/ui/primitives/FullScreenModal.tsx` and `SectionCard.tsx` (+ variants). Leave the still-open items (batch status polling, section-key consolidation, ops-runner debug-stub gate, `EditNominationLayoutModal` resync) untouched — those are Phases A/C/D.

- [ ] **Step 2: Update the architecture doc**

In `docs/features/admin-ops/architecture.md`, describe the new primitives (`FullScreenModal` headless stepper; `SectionCard` core + `.Review`/`.PromptEditor` variants), the module layout (`ui/primitives`, `ui/shared`, `sections`, `seeding`, `manage`), and note the inert slots reserved for Phases C/D. Keep it brief per the docs SOP. Ensure it's still linked from `docs/README.md`.

- [ ] **Step 3: Commit**

```bash
git add docs/tech-debt.md docs/features/admin-ops/architecture.md docs/README.md
git commit -m "docs(admin): record Phase B primitives in tech-debt + admin-ops-modal architecture"
```

---

## Self-Review

**Spec coverage:**
- FullScreenModal + headless stepper (single-step = title only) → Task 1. ✓
- SectionCard headless core + subtitle slot → Task 2. ✓
- `.PromptEditor` / `.Review` variants → Task 3. ✓
- Inert slots for C/D (editable title/subtitle, empty-state, poll, copy-error) → copy-error + add-actions land in Task 3's Review wrapper; editable-title/empty-state/poll are explicitly deferred (noted in Task 2 interfaces and Task 7 architecture note). ✓
- Recompose seeding modal (zero behavior change) → Tasks 4–5, guarded by the existing test suite. ✓
- Module reorg (ui/primitives, ui/shared, sections, seeding, manage) + repoint lazy import → Task 6. ✓
- Tech-debt + architecture doc updates → Task 7. ✓
- Storybook + tsc + lint + parity verification → in every task. ✓

**Placeholder scan:** No TBD/TODO; every code step has full code or a verbatim-copy instruction with exact source line refs.

**Type consistency:** `FullScreenModalStep.footer` (descriptor | render-fn), `StepNav`, `FooterDescriptor` consistent across Tasks 1 & 4. `SectionCardProps` (Task 2) consumed by both variant wrappers (Task 3) with matching prop names. `SectionCardReviewProps`/`SectionCardPromptEditorProps` consumed by Task 5 with the same fields.

**Open verification during implementation:** confirm `Checkbox` import path/casing and the exact error-pill/post-as-toggle markup against the current `ConfigureStep.tsx`/`ReviewStep.tsx` when recomposing (Task 3 note + Task 5).
