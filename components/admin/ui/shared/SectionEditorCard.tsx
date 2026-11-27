'use client';
// components/admin/ui/shared/SectionEditorCard.tsx
//
// Shared card used by ManageModal, the seed ReviewStep and the Admin Hub. Everything
// arrives via props; its only state is which footer panel (Paste from AI, a section's
// `review.panels`) is expanded — inside the card, since a popover would portal under
// the hub's dialog.
// The card title is always the plain section.label (NOT editable); title/subtitle
// editing was moved to the layout card's pencil (Task 8).

import React from 'react';
import { ChevronUp, ClipboardPaste, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { SectionCardReview } from '@/components/admin/ui/primitives/SectionCard.Review';
import { SectionBody } from '@/components/admin/ui/primitives/SectionBody';
import { PasteFromAIPanel, usePromptCopy } from '@/components/admin/sections/PasteFromAIPanel';
import type { ManageSection, ModalContext } from '@/components/admin/manage/types';
import type { StoredPromptLike } from '@/components/admin/sections/promptPaste';
import { scrollRowIntoView } from '@/utils/admin/scrollRowIntoView';

export interface SectionEditorCardProps {
  section: ManageSection;                 // provides label, review, ai?.promptKey, save.attributable
  value: string;                          // accordion id (section.id)
  items: unknown[];                       // current draft rows for this section
  onChange: (next: unknown[]) => void;    // replace this section's draft
  disabled?: boolean;                     // saving / generation-failed
  status?: React.ReactNode;               // status badge (flow-specific, built by caller)
  errors?: string[];                      // per-row zod errors
  failure?: { message: string; clipboardText: string };
  attributable?: boolean;                 // section.save.attributable
  postAsDlogos?: boolean;                 // attribution toggle state
  onPostAsDlogosChange?: (v: boolean) => void;
  promptStored?: StoredPromptLike;        // active prompt for the paste panel
  promptsLoading?: boolean;
  ctx: ModalContext;
  onApplyPastedRows: (rows: unknown[]) => void; // caller decides append vs replace (singleItem)
  // Body phase is derived by the caller (loading/error differ per flow):
  phase: 'loading' | 'error' | 'ready';
  errorMessage?: string | null;
}

export function SectionEditorCard({
  section,
  value,
  items,
  onChange,
  disabled,
  status,
  errors,
  failure,
  attributable,
  postAsDlogos,
  onPostAsDlogosChange,
  promptStored,
  promptsLoading,
  ctx,
  onApplyPastedRows,
  phase,
  errorMessage,
}: SectionEditorCardProps) {
  const s = section;
  const [openPanel, setOpenPanel] = React.useState<string | null>(null);
  const promptCopy = usePromptCopy({ ctx, promptKey: s.ai?.promptKey, stored: promptStored, promptsLoading });
  const panelRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (openPanel) scrollRowIntoView(panelRef.current);
  }, [openPanel]);

  // Every expandable footer panel, in footer order: the section's own, then Paste from AI.
  const panels: { id: string; label: string; icon: React.ReactNode; body: React.ReactNode; onOpen?: () => void }[] = [
    ...(s.review.panels ?? []).map((p) => ({
      id: p.id,
      label: p.label,
      icon: <Plus className="w-3 h-3" />,
      body: <p.Panel items={items as never} onChange={(next: unknown[]) => onChange(next)} disabled={disabled} />,
    })),
    // Copy prompt + paste the AI's JSON back as new rows.
    ...(s.ai?.promptKey
      ? [
          {
            id: '__paste',
            label: 'Paste from AI',
            icon: <ClipboardPaste className="w-3 h-3" />,
            // The prompt is copied by the click itself, before the panel opens — the
            // clipboard write needs the click's user activation (Safari).
            onOpen: () => promptCopy.copyPrompt(false),
            body: (
              <PasteFromAIPanel
                sectionId={s.id}
                sectionLabel={s.label}
                copyState={promptCopy.copyState}
                onCopy={() => promptCopy.copyPrompt(true)}
                copyDisabled={promptCopy.copyDisabled}
                onApplyRows={onApplyPastedRows}
                onDone={() => setOpenPanel(null)}
                disabled={disabled}
              />
            ),
          },
        ]
      : []),
  ];
  const open = panels.find((p) => p.id === openPanel);

  const addActions = [
    // Custom footer control — bound to this section's draft.
    ...(s.review.FooterActions
      ? [
          <s.review.FooterActions
            key="__footer_actions"
            items={items as never}
            onChange={(next: unknown[]) => onChange(next)}
            disabled={disabled}
          />,
        ]
      : []),
    // Per-section add-row buttons.
    ...(s.review.addActions?.map((a) => (
      <Button
        key={a.label}
        variant="outline"
        size="sm"
        onClick={() => onChange(a.apply(items, ctx))}
        disabled={disabled}
        className="gap-1.5 h-7 text-xs"
      >
        <Plus className="w-3 h-3" />
        {a.label}
      </Button>
    )) ?? []),
    // Panel toggles: each expands its panel above the footer, one at a time.
    ...panels.map((p) => (
      <Button
        key={p.id}
        variant="outline"
        size="sm"
        onClick={() => {
          if (openPanel === p.id) return setOpenPanel(null);
          p.onOpen?.();
          setOpenPanel(p.id);
        }}
        disabled={disabled || phase !== 'ready'}
        aria-expanded={openPanel === p.id}
        className={`gap-1.5 h-7 text-xs${openPanel === p.id ? ' bg-accent text-accent-foreground' : ''}`}
      >
        {openPanel === p.id ? <ChevronUp className="w-3 h-3" /> : p.icon}
        {p.label}
      </Button>
    )),
  ];

  const footerRight = (attributable || s.review.FooterRight) ? (
    <>
      {attributable && (
        <Label className="flex items-center gap-2 text-[11px] text-muted-foreground">
          Post as @dlogosxyz
          <Switch
            checked={!!postAsDlogos}
            onCheckedChange={onPostAsDlogosChange}
            disabled={disabled}
          />
        </Label>
      )}
      {s.review.FooterRight && (
        <s.review.FooterRight
          items={items as never}
          onChange={(next: unknown[]) => onChange(next)}
          disabled={disabled}
        />
      )}
    </>
  ) : undefined;

  return (
    <SectionCardReview
      value={value}
      title={s.label}
      status={status}
      errors={errors}
      failure={failure}
      disabled={disabled}
      addActions={addActions}
      footerRight={footerRight}
    >
      <SectionBody phase={phase} errorMessage={errorMessage}>
        <s.review.Component
          items={items as never}
          onChange={(next) => onChange(next as unknown[])}
          disabled={disabled}
          hideInternalAdd={!!s.review.addActions}
          rowSchema={s.review.rowSchema}
          context={ctx}
          {...(s.review.props ?? {})}
        />
        {open && (
          <div ref={panelRef} data-section-panel={open.id} className="space-y-3 rounded-xl border bg-card px-5 py-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{open.label}</span>
              <button
                type="button"
                onClick={() => setOpenPanel(null)}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label={`Close ${open.label}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {open.body}
          </div>
        )}
      </SectionBody>
    </SectionCardReview>
  );
}
