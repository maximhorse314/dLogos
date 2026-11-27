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
  /** False: no pencil and no Save — the card only selects (a podcast manager; prompts are global). */
  editable?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function SectionCardPromptEditor({
  value, title, checked, onCheckedChange, status,
  open: _open, onToggleOpen, subHeader, onSave, onCancel, saving = false, editable = true, className, children,
}: SectionCardPromptEditorProps) {
  const header = (
    <AccordionPrimitive.Header className="m-0 flex">
      <div className="flex flex-1 items-center px-5 py-4 gap-3">
        <Checkbox
          checked={checked}
          onCheckedChange={(v) => onCheckedChange(Boolean(v))}
          onClick={(e) => e.stopPropagation()}
        />
        <span className={`flex-1 text-sm ${checked ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>
          {title}
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {status}
          {editable && (
          <AccordionPrimitive.Trigger asChild>
            <button
              type="button"
              aria-label="Edit prompt"
              onClick={onToggleOpen}
              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </AccordionPrimitive.Trigger>
          )}
        </span>
      </div>
    </AccordionPrimitive.Header>
  );

  const footer = editable && onSave ? (
    <div className="flex justify-end gap-2 px-5 py-4 bg-muted/30">
      {onCancel && (
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      )}
      <Button size="sm" onClick={onSave} disabled={saving}>
        Save
      </Button>
    </div>
  ) : undefined;

  return (
    <SectionCard value={value} className={className} header={header} subHeader={subHeader} footer={footer}>
      {children}
    </SectionCard>
  );
}
