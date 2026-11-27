// components/admin/manage/paste/PasteFromClaudeDrawer.tsx
//
// Reusable "paste model output" drawer extracted from SeedingModal. The
// drawer owns its own input/loading/error state internally; the parent only
// controls visibility (open / onOpenChange) and decides what to do with the
// parsed rows via onApplyRows.
//
// Behavior preserved 1:1 from the inline version that used to live in
// SeedingModal:
//   - When the drawer opens AND fullPromptToCopy is non-empty, the assembled
//     prompt is copied to the clipboard (success/failure surfaced via toast).
//   - "Replace existing items" toggle defaults to replaceExistingDefault and
//     is locked ON + disabled when forceReplaceExisting is true.
//   - Parser failures show a friendly inline error pill with a copy-to-
//     clipboard button for the raw error text. The parent never sees parse
//     failures — onApplyRows is only invoked on a successful parse with at
//     least one row.
//   - On a successful apply, the drawer closes itself via onOpenChange(false).

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Loader2, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { parseOutput, type ParserSpec } from '@/utils/ai/parsers';
import { toast } from 'sonner';

export type ApplyMode = 'replace' | 'append';

export interface PasteFromClaudeDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parserSpec: ParserSpec;
  /**
   * Section label used in toast messages and the friendly error text.
   * Falls back to "this section" when omitted.
   */
  label?: string;
  /**
   * If provided, the assembled prompt is copied to the clipboard the first
   * time the drawer opens. The manual-edit flow leaves this undefined.
   */
  fullPromptToCopy?: string;
  /** Initial value of the replace-existing toggle. */
  replaceExistingDefault?: boolean;
  /** Locks the replace toggle ON and disables it (singleItem sections). */
  forceReplaceExisting?: boolean;
  /**
   * Called only on a successful parse with at least one row. Parent decides
   * whether to replace its draft or append to it based on `mode`.
   */
  onApplyRows: (rows: unknown[], mode: ApplyMode) => void;
  /** Reflects parent-side reasons the drawer shouldn't accept input. */
  disabled?: boolean;
}

function friendlyParseError(raw: string, label: string): string {
  if (raw.includes('JSON parse failed')) {
    const detail = raw.replace(/^.*JSON parse failed:\s*/, '').trim();
    return `"${label}" has malformed JSON — ${detail}. Common cause: unescaped quotes inside a string value (use \\" or rephrase).`;
  }
  if (raw.includes('No JSON object found') || raw.includes('No JSON array found')) {
    return `Couldn't find a JSON block in the pasted text — make sure you copied the full output.`;
  }
  if (raw.includes('Schema error')) {
    const issues = parseZodIssues(raw);
    if (issues.length > 0) {
      const head = issues.slice(0, 2).join('; ');
      const more = issues.length > 2 ? ` (+${issues.length - 2} more)` : '';
      return `"${label}" failed validation — ${head}${more}.`;
    }
    return `The pasted output doesn't match the expected shape for "${label}".`;
  }
  if (raw.includes('Empty content')) {
    return `Nothing to add — the textarea is empty.`;
  }
  return `Couldn't parse the pasted output for "${label}".`;
}

// Zod's safeParse error.message is a JSON array of issues; pull the path +
// message off each so the toast can surface the failing field name instead
// of a generic "didn't match shape" line.
function parseZodIssues(raw: string): string[] {
  const match = raw.match(/Schema error: ([\s\S]+)/);
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[1]);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((i) => {
      const path = Array.isArray(i?.path) ? i.path.join('.') : '';
      const msg = typeof i?.message === 'string' ? i.message : 'invalid';
      return path ? `${path}: ${msg}` : msg;
    });
  } catch {
    return [];
  }
}

export function PasteFromClaudeDrawer(props: PasteFromClaudeDrawerProps) {
  const {
    open,
    onOpenChange,
    parserSpec,
    label,
    fullPromptToCopy,
    replaceExistingDefault,
    forceReplaceExisting,
    onApplyRows,
    disabled,
  } = props;

  const sectionLabel = label ?? 'this section';

  // Internal drawer state. `pastedText` is intentionally held here (not
  // lifted) so the parent stays minimal — matches the inline version's
  // behavior where the textarea reset on close.
  const [pastedText, setPastedText] = useState('');
  const [replaceExisting, setReplaceExisting] = useState<boolean>(
    !!forceReplaceExisting || !!replaceExistingDefault,
  );
  const [processing, setProcessing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  // Reset internal state every time the drawer is reopened, and copy the
  // assembled prompt to the clipboard if one was supplied. Matches the
  // inline UX where each open started fresh.
  useEffect(() => {
    if (!open) return;
    setPastedText('');
    setReplaceExisting(!!forceReplaceExisting || !!replaceExistingDefault);
    setProcessing(false);
    setLastError(null);

    if (fullPromptToCopy && fullPromptToCopy.trim() && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(fullPromptToCopy).then(
        () => toast.success(`${sectionLabel}: prompt copied`),
        () => toast.error('Could not copy to clipboard'),
      );
    }
    // We intentionally only react to `open` flipping true; subsequent prop
    // changes during a single open shouldn't wipe the textarea.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleClose = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const handleAdd = useCallback(() => {
    if (!pastedText.trim()) return;
    setProcessing(true);
    setLastError(null);

    const result = parseOutput(pastedText, parserSpec);

    if (result.items.length === 0) {
      const fullErr = result.warnings.join('\n');
      const friendly = friendlyParseError(fullErr, sectionLabel);
      toast.error(friendly, {
        action: { label: 'Copy', onClick: () => navigator.clipboard?.writeText(fullErr) },
      });
      setProcessing(false);
      setLastError(fullErr);
      return;
    }

    const mode: ApplyMode = replaceExisting ? 'replace' : 'append';
    onApplyRows(result.items, mode);
    toast.success(
      `${sectionLabel}: added ${result.items.length} item${result.items.length === 1 ? '' : 's'}`,
    );
    setProcessing(false);
    onOpenChange(false);
  }, [pastedText, parserSpec, replaceExisting, sectionLabel, onApplyRows, onOpenChange]);

  if (!open) return null;

  const replaceLocked = !!forceReplaceExisting;
  const replaceLabel = replaceLocked ? 'item' : 'items';

  return (
    <div className="rounded-xl border bg-card overflow-hidden divide-y">
      <div className="px-5 py-3 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Paste model output
        </span>
        <button
          type="button"
          onClick={handleClose}
          className="text-muted-foreground hover:text-foreground"
          aria-label="Close drawer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="px-5 py-4 space-y-2">
        <p className="text-[10px] text-muted-foreground">
          Paste raw JSON. If copying from Claude.ai or ChatGPT, use the &ldquo;Copy code&rdquo; button on the code block — copying the rendered output mangles URLs.
        </p>
        <AutoGrowTextarea
          value={pastedText}
          onChange={(v) => { setPastedText(v); setLastError(null); }}
          placeholder="Paste the JSON output here…"
          minHeight={120}
          maxHeight={360}
          disabled={processing || disabled}
          className={`text-xs font-mono ${lastError ? 'border-destructive focus-visible:ring-destructive/30' : ''}`}
        />
      </div>
      <div className="px-5 py-3 flex items-center justify-between gap-3">
        <Label className="flex items-center gap-2 text-xs cursor-pointer">
          <Switch
            checked={replaceLocked ? true : replaceExisting}
            onCheckedChange={(on) => { if (!replaceLocked) setReplaceExisting(!!on); }}
            disabled={replaceLocked || processing}
          />
          Replace existing {replaceLabel}
        </Label>
        <div className="flex items-center gap-1.5">
          {lastError && (
            <TooltipProvider delayDuration={200}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(lastError)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-destructive hover:bg-destructive/10"
                    aria-label="Copy error message"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>copy error message</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          <Button
            size="sm"
            onClick={handleAdd}
            disabled={!pastedText.trim() || processing || disabled}
            className="gap-1.5"
          >
            {processing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
            Add
          </Button>
        </div>
      </div>
    </div>
  );
}

export default PasteFromClaudeDrawer;
