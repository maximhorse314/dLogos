'use client';

// Step 1 — section picker + per-section prompt editor (accordion).

import React from 'react';
import { Check, Loader2 } from 'lucide-react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SectionCardPromptEditor } from '@/components/admin/ui/primitives/SectionCard.PromptEditor';
import { RenderField } from '@/components/admin/manage/fields/renderField';
import { modelsForProvider } from '@/constants/aiModels';
import type { Provider } from '@/constants/aiModels';
import { PROVIDER_NAMES, PROVIDER_LABELS } from '@/constants/providers';
import { toolsForProvider, toolIdsFromMarkers, sameToolIds } from '@/constants/seedTools';
import type { FieldDef } from '@/components/admin/manage/fields/types';
import type { ProviderName } from '@/components/admin/manage/types';
import type { SeedingFlow } from '../useSeedingFlow';
import { promptRegistry, isPromptKey } from '@/constants/ai_prompt_registry';

// Derived from the canonical provider set + its label map, so adding a provider
// to constants/providers.ts puts it in this dropdown with no change here.
const PROVIDER_OPTIONS: { value: ProviderName; label: string }[] = PROVIDER_NAMES.map((value) => ({
  value,
  label: PROVIDER_LABELS[value],
}));

// FieldDef declarations for the prompt editor's prompt textareas. The
// values are wired to per-section EditState (user/system) via the onChange
// callback in the JSX below — RenderField only knows how to render generic
// fields; the modal owns the state plumbing.
//
// Provider selection is intentionally NOT a FieldDef — it renders from
// PROVIDER_OPTIONS inline in the prompt editor below, next to the model dropdown
// (a tab-strip was the original UX; it stopped scaling once the provider list grew
// past three).
// Admin-facing labels only — internally these remain the user/system prompts
// (keys user_prompt / system_prompt unchanged).
const USER_PROMPT_FIELD: FieldDef = {
  kind: 'textarea',
  key: 'user_prompt',
  label: 'Task instructions',
  placeholder: 'Edit the task instructions…',
  minHeight: 48,
  maxHeight: 10000,
  className: 'text-xs font-mono',
};
const SYSTEM_PROMPT_FIELD: FieldDef = {
  kind: 'textarea',
  key: 'system_prompt',
  label: 'LLM Persona',
  placeholder: 'Edit the LLM persona…',
  minHeight: 48,
  maxHeight: 10000,
  className: 'text-xs font-mono',
};

function extractVars(template: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const re = /\{\{(\w+)\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template)) !== null) {
    if (!seen.has(m[1])) { seen.add(m[1]); out.push(m[1]); }
  }
  return out;
}

/**
 * `canEditPrompts` false (a podcast manager): the sections still select and take
 * their setup inputs, but no pencil, no expanding card and no Save — a prompt is
 * shared by every podcast, and its route (`PUT /admin/ai-prompts/[key]`) is
 * dLogos-admin-only.
 */
export function ConfigureStep({ flow, canEditPrompts = true }: { flow: SeedingFlow; canEditPrompts?: boolean }) {
  const {
    sections, selected, setSelected, openAccordionId, setOpenAccordionId,
    edits, updateEdit, storedPrompts, promptsLoading,
    sectionInputs, updateSectionInput, handleSavePromptEdits, isSaving, context,
  } = flow;

  // Append a `{{var}}` token to a section's user prompt. Guarded against a
  // double-fired click (a synthetic pointer+click pair, or a re-render landing
  // between two fires) that would otherwise insert the variable twice on a
  // single tap: the same (section, var) can't insert again until the next frame,
  // by which point a genuine second click is far away.
  const insertGuard = React.useRef<string | null>(null);
  const insertVar = React.useCallback(
    (sectionId: string, currentDraft: string, v: string) => {
      const key = `${sectionId}:${v}`;
      if (insertGuard.current === key) return;
      insertGuard.current = key;
      requestAnimationFrame(() => { if (insertGuard.current === key) insertGuard.current = null; });
      updateEdit(sectionId, { draftUser: `${currentDraft} {{${v}}}` });
    },
    [updateEdit],
  );
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h2 className="text-xl font-semibold tracking-tight">Choose what to seed</h2>
        <p className="text-sm text-muted-foreground">
          Select sections to seed.{canEditPrompts && " Click the pencil to customize the prompt for any section."}
        </p>
      </div>
      <AccordionPrimitive.Root
        type="single"
        collapsible
        value={canEditPrompts ? openAccordionId : ""}
        onValueChange={(v) => { if (canEditPrompts) setOpenAccordionId(v); }}
        className="space-y-3"
      >
        {sections.map((s) => {
          const isSelected = selected.has(s.id);
          const e = edits[s.id];
          const promptKey = s.ai?.promptKey;
          const stored = promptKey ? storedPrompts[promptKey] : undefined;
          // The prompt is "missing" only once the fetch has settled with no row for
          // this key — then the editor lets the admin author + create it on save.
          const notFound = !!promptKey && !stored && !promptsLoading;
          const isDirty = !!(e && (stored
            ? (e.draftUser !== (stored.user_prompt ?? '') ||
               e.draftSystem !== (stored.system_prompt ?? '') ||
               e.draftProvider !== stored.provider ||
               e.draftModel !== (stored.model ?? null) ||
               !sameToolIds(e.draftTools, toolIdsFromMarkers(stored.tools)))
            // Not-found: any non-empty draft is a pending create.
            : (e.draftUser.trim() || e.draftSystem.trim())));
          const status: 'saved' | 'default' = e?.savedAt && !isDirty ? 'saved' : 'default';
          const Setup = s.ai?.SetupComponent ?? s.job?.SetupComponent;
          // Declared vars come from the registry even when the DB row is missing.
          const registryVars = promptKey && isPromptKey(promptKey) ? promptRegistry[promptKey].declaredVars : [];
          const userPromptVars = stored ? (stored.declared_vars ?? extractVars(stored.user_prompt ?? '')) : registryVars;
          return (
            <SectionCardPromptEditor
              key={s.id}
              value={s.id}
              editable={canEditPrompts}
              title={s.label}
              className={`transition-colors ${isSelected ? 'border-foreground/20' : 'border-border hover:border-foreground/15'}`}
              checked={isSelected}
              onCheckedChange={() => setSelected((prev) => {
                const next = new Set(prev);
                if (next.has(s.id)) next.delete(s.id); else next.add(s.id);
                return next;
              })}
              status={
                status === 'saved' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-medium">
                    <Check className="w-2.5 h-2.5" strokeWidth={3} /> saved
                  </span>
                ) : undefined
              }
              open={openAccordionId === s.id}
              onToggleOpen={() => setOpenAccordionId(openAccordionId === s.id ? '' : s.id)}
              subHeader={
                Setup && isSelected ? (
                  <Setup
                    inputs={sectionInputs[s.id] ?? {}}
                    onChange={(key, value) => updateSectionInput(s.id, key, value)}
                    context={context}
                    disabled={isSaving}
                  />
                ) : undefined
              }
            >
              <div className="bg-muted/30 p-6">
                {/* A background-job section has no prompt — say what it does instead. */}
                {s.job && <p className="text-xs text-muted-foreground leading-relaxed">{s.job.configureNote}</p>}
                {promptKey && promptsLoading && !stored && !e && (
                  <p className="text-xs text-muted-foreground py-4">Loading prompt…</p>
                )}
                {notFound && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 pb-3">
                    No saved prompt for <code className="font-mono">{promptKey}</code> yet — edit below and Save to create it.
                  </p>
                )}
                {e && (
                  <div className="rounded-xl border bg-card overflow-hidden divide-y">
                    {/* Persona + Task instructions live in ONE section (no divider
                        between them), each with its own label. LLM Persona (system
                        prompt) first, then Task instructions (user prompt) with the
                        variable-insertion chips below it. */}
                    <div className="px-5 py-4 space-y-4">
                      <RenderField
                        def={SYSTEM_PROMPT_FIELD}
                        value={e.draftSystem}
                        onChange={(v) => updateEdit(s.id, { draftSystem: v as string })}
                      />
                      <div className="space-y-3">
                        <RenderField
                          def={USER_PROMPT_FIELD}
                          value={e.draftUser}
                          onChange={(v) => updateEdit(s.id, { draftUser: v as string })}
                        />
                        {userPromptVars.length > 0 && (
                          <div className="flex flex-wrap gap-1 text-[10px]">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70 self-center mr-1">
                              Variables:
                            </span>
                            {userPromptVars.map((v) => (
                              <button
                                key={v}
                                type="button"
                                onClick={() => insertVar(s.id, e.draftUser, v)}
                                className="rounded-full bg-muted px-2 py-0.5 font-mono text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                                title="Click to insert"
                              >{`{{${v}}}`}</button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    {/* Output structure (read-only) */}
                    <details className="group bg-muted/20">
                      <summary className="text-xs font-semibold uppercase tracking-wide text-muted-foreground cursor-pointer px-5 py-5 hover:bg-muted/40 transition-colors select-none flex items-center justify-between">
                        <span>Output structure <span className="font-normal normal-case text-muted-foreground/60">(read-only)</span></span>
                        <span className="text-[10px] text-muted-foreground/60 group-open:hidden">click to expand</span>
                      </summary>
                      <pre className="px-5 pb-6 pt-2 text-[11px] whitespace-pre-wrap text-muted-foreground font-mono leading-relaxed">
                        {stored?.output_schema ? JSON.stringify(stored.output_schema, null, 2) : 'No output schema registered for this key.'}
                      </pre>
                    </details>
                    {/* Model & provider — moved to the bottom and styled like the
                        collapsible rows above, but static (not expandable): label
                        on the left, the provider tab-strip + model dropdown on the
                        right. Opaque muted band so it doesn't read as transparent
                        in light mode. */}
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-5 bg-muted dark:bg-muted/30">
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Model</span>
                        <p className="text-[11px] text-muted-foreground/60">
                          Routed to the selected provider&apos;s API.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {/* Provider — dropdown matching the model selector. The flow
                            hook re-points the model to the new provider's default
                            when draftProvider changes, so the pair never goes stale.
                            Menus sit at z-[130], above the Admin Hub's dialog (z-101). */}
                        <Select
                          value={e.draftProvider}
                          onValueChange={(v) => updateEdit(s.id, { draftProvider: v as ProviderName })}
                        >
                          <SelectTrigger className="h-8 text-xs min-w-[140px] max-w-[200px] bg-background">
                            <SelectValue placeholder="Provider…" />
                          </SelectTrigger>
                          <SelectContent className="z-[130]">
                            {PROVIDER_OPTIONS.map((p) => (
                              <SelectItem key={p.value} value={p.value} className="text-xs">
                                {p.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Select
                          value={e.draftModel}
                          onValueChange={(v) => updateEdit(s.id, { draftModel: v })}
                        >
                          <SelectTrigger className="h-8 text-xs min-w-[160px] max-w-[220px] bg-background">
                            <SelectValue placeholder="Select model…" />
                          </SelectTrigger>
                          <SelectContent className="z-[130]">
                            {modelsForProvider(e.draftProvider as Provider).map((m) => (
                              <SelectItem key={m.id} value={m.id} className="text-xs">
                                {m.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {/* Tools — extra capabilities the model can use, shown for the
                        current provider only, with consistent user-facing labels
                        (providers may name them differently). Toggling writes the
                        canonical {type} markers on the prompt's `tools`. */}
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-5 bg-muted dark:bg-muted/30">
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tools</span>
                        <p className="text-[11px] text-muted-foreground/60">
                          Extra capabilities the model can use while generating.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        {toolsForProvider(e.draftProvider).length === 0 ? (
                          <span className="text-[11px] italic text-muted-foreground/60">
                            No tools for this provider.
                          </span>
                        ) : (
                          toolsForProvider(e.draftProvider).map((t) => (
                            <Label
                              key={t.id}
                              className="flex items-center gap-1.5 text-xs text-muted-foreground"
                              title={t.description}
                            >
                              {t.label}
                              <Switch
                                checked={e.draftTools.includes(t.id)}
                                onCheckedChange={(on) =>
                                  updateEdit(s.id, {
                                    draftTools: on
                                      ? [...e.draftTools, t.id]
                                      : e.draftTools.filter((x) => x !== t.id),
                                  })
                                }
                              />
                            </Label>
                          ))
                        )}
                      </div>
                    </div>
                    {/* Footer actions — kept as a plain inline row (NOT the
                        wrapper's sticky footer slot) to preserve the original
                        ConfigureStep appearance exactly. The spinner + isDirty
                        disabled state are inline here because the wrapper's
                        built-in Save button does not support a custom disabled
                        predicate or a spinner icon. */}
                    <div className="flex justify-end gap-2 px-5 py-4 bg-muted/30">
                      <Button variant="ghost" size="sm" onClick={() => setOpenAccordionId('')}>Cancel</Button>
                      <Button
                        size="sm"
                        onClick={() => handleSavePromptEdits(s.id)}
                        disabled={e.saving || !isDirty}
                        className="gap-1.5"
                      >
                        {e.saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                        Save
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </SectionCardPromptEditor>
          );
        })}
      </AccordionPrimitive.Root>
    </div>
  );
}
