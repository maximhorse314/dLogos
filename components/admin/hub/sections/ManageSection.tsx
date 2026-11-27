"use client";
// components/admin/hub/sections/ManageSection.tsx
//
// The Manage rail section — ManageModal's accordion body, ported to live inside
// the Hub instead of a second full-screen dialog. Reuses useManageDrafts and the
// same section-card rendering verbatim; drops the modal shell (title, the
// "Manage this page" intro heading — the Hub already has a header) and the
// footer's Close button (there is nothing to dismiss — the admin leaves by
// picking another rail item or closing the Hub).
//
// closeBlocked-while-saving and reload-on-close-after-a-successful-save both
// move up to the Hub level (HubFlowGuardContext): this section only reports its
// own busy/saved state, and stays mounted (just hidden) when the admin switches
// to another rail tab mid-save, so nothing is lost.

import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Copy, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { SectionCardReview } from "@/components/admin/ui/primitives/SectionCard.Review";
import { SectionEditorCard } from "@/components/admin/ui/shared/SectionEditorCard";
import { Button } from "@/components/ui/button";
import { useAdminPromptsQuery } from "@/hooks/queries/useAdminPrompts";
import { rowErrorMessages } from "@/utils/admin/validateRows";
import { describeOpsError, seedErrorClipboardText } from "@/utils/seedErrors";
import { useManageDrafts } from "@/components/admin/manage/ManageModal/useManageDrafts";
import { PageLayoutCard } from "@/components/admin/manage/ManageModal/PageLayoutCard";
import { toggleVisibility, resetOrder, resetVisibility } from "@/components/admin/manage/ManageModal/pageLayout";
import { useHubFlowGuard } from "../HubFlowGuardContext";
import { modalContextFor } from "./seedManageContext";
import type { HubEntity } from "../types";

export interface ManageSectionProps {
  entity: HubEntity;
  onFooterChange: (footer: React.ReactNode | null) => void;
}

export function ManageSection({ entity, onFooterChange }: ManageSectionProps) {
  const built = modalContextFor(entity);
  const { reportBusy, reportSaved } = useHubFlowGuard();

  // Guaranteed non-null: AdminHubModal only mounts this section once
  // manageAvailableFor(entity) is true, and that gate implies modalContextFor
  // resolves. Kept as a runtime check so a future drift between the two fails
  // loudly instead of crashing inside useManageDrafts.
  if (!built) throw new Error("ManageSection mounted for an entity Manage is not available for");
  const { surface, context } = built;
  const isNomination = surface === "nomination";

  const {
    sections, bySection, drafts, setSectionDraft, postAsDlogos, setPostAsDlogos,
    pageConfigLoaded, layoutRows, hidden, activitySpeed, setSectionTitle, setSectionSubtitle,
    setLayoutRows, setHidden, setActivitySpeed, clearSectionTitles,
    dirty, justSaved, reloading, getInvalidSections, save, saves,
  } = useManageDrafts(context, surface);

  const { byKey: storedPrompts, isLoading: promptsLoading } = useAdminPromptsQuery();

  // Sections render immediately and stay COLLAPSED — the admin expands only
  // what they need (see ManageModal.tsx for the same fix, ported here).
  const [openIds, setOpenIds] = useState<string[]>([]);

  const savedSuccessfullyRef = useRef(false);
  useEffect(() => {
    if (!saves.allDone) return;
    const anySaved = Object.values(saves.statusBySection).some(
      (st) => st.status === "succeeded" || st.status === "noop",
    );
    if (anySaved) {
      savedSuccessfullyRef.current = true;
      reportSaved("manage");
    }
  }, [saves.allDone, saves.statusBySection, reportSaved]);

  useEffect(() => {
    reportBusy("manage", { blocked: saves.isSaving, message: "Saving changes…" });
    return () => reportBusy("manage", { blocked: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saves.isSaving]);

  const labelForSection = (id: string): string =>
    id === "page_config" ? "Page layout & title" : sections.find((s) => s.id === id)?.label ?? id;

  const failedList = Object.entries(saves.statusBySection)
    .filter(([, st]) => st.status === "failed" || st.status === "submit-failed")
    .map(([id, st]) => ({ id, label: labelForSection(id), error: (st as { error?: string | null }).error || "Save failed" }));
  const failedKey = failedList.map((f) => f.id).join(",");
  const pageConfigError = failedList.find((f) => f.id === "page_config")?.error ?? null;

  const copyText = (text: string) =>
    void navigator.clipboard?.writeText(text).then(
      () => toast.success("Copied"),
      () => toast.error("Could not copy to clipboard"),
    );
  const copyAllErrors = () => copyText(failedList.map((f) => `${f.label}: ${f.error}`).join("\n"));

  useEffect(() => {
    if (!failedKey) return;
    setOpenIds((prev) => {
      const add = failedList.map((f) => (f.id === "page_config" ? "page_layout" : f.id)).filter((id) => !prev.includes(id));
      return add.length ? [...prev, ...add] : prev;
    });
    const combinedDetail = failedList.map((f) => `${f.label}: ${f.error}`).join("\n");
    const friendly = describeOpsError(undefined, combinedDetail);
    toast.error(
      failedList.length === 1 ? `${failedList[0].label} — ${friendly}` : friendly,
      { action: { label: "Copy", onClick: () => copyText(combinedDetail) } },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failedKey]);

  const [submitting, setSubmitting] = useState(false);
  const handleSave = async () => {
    if (submitting || saves.isSaving || reloading || !dirty) return;
    const invalid = getInvalidSections();
    if (invalid.length > 0) {
      setOpenIds((prev) => Array.from(new Set([...prev, ...invalid])));
      toast.error(
        invalid.length === 1 ? "Fix the highlighted fields before saving." : `Fix the highlighted fields in ${invalid.length} sections before saving.`,
      );
      return;
    }
    setSubmitting(true);
    try {
      await save();
    } finally {
      setSubmitting(false);
    }
  };
  // Latest-value ref, not a dep of the footer effect below — `save` (from
  // useManageDrafts, backed by useSectionSaves' useMutation) gets a new
  // identity every render, so a useCallback keyed on it (and thus handleSave)
  // would too, re-firing that effect every render and looping (see
  // SeedSection.tsx's header comment for the same bug on the Seed side).
  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;
  const saveDisabled = submitting || saves.isSaving || reloading || !dirty;
  const controlsDisabled = saves.isSaving || reloading;

  const footerStatus =
    saves.isSaving || submitting ? (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" /> Saving…
      </span>
    ) : saves.pollError ? (
      <span className="inline-flex items-center gap-1.5 text-sm text-amber-600 dark:text-amber-400 max-w-[55ch]" title={saves.pollError}>
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span className="truncate">{saves.pollError}</span>
        <button
          type="button"
          onClick={() => copyText(saves.pollError!)}
          className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-md text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 transition-colors shrink-0"
          aria-label="Copy message"
          title="Copy message"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
      </span>
    ) : failedList.length > 0 ? (
      <span className="inline-flex items-center gap-1.5 text-sm text-destructive max-w-[60ch]">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span className="truncate">Failed: {failedList.map((f) => f.label).join(", ")}</span>
        <button
          type="button"
          onClick={copyAllErrors}
          className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-md text-destructive hover:bg-destructive/15 transition-colors shrink-0"
          aria-label="Copy error messages"
          title="Copy error messages"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
      </span>
    ) : justSaved ? (
      <span className="inline-flex items-center gap-1.5 text-sm text-emerald-600">
        <Check className="w-4 h-4" /> Saved
      </span>
    ) : undefined;

  // Reported to the parent — HubShell renders it OUTSIDE the scrollable main
  // panel so it always spans the panel's full width and sits at its bottom
  // (see SeedSection.tsx's header comment for why `failedKey`/booleans, not
  // `failedList` itself, drive this: a fresh array every render would loop).
  useEffect(() => {
    onFooterChange(
      <>
        <span>{footerStatus}</span>
        <Button className="ml-auto" onClick={() => void handleSaveRef.current()} disabled={saveDisabled}>
          Save changes
        </Button>
      </>,
    );
    return () => onFooterChange(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saves.isSaving, submitting, saves.pollError, failedKey, justSaved, saveDisabled, onFooterChange]);

  return (
    <section className="max-w-3xl mx-auto w-full px-1 space-y-4">
        <AccordionPrimitive.Root type="multiple" value={openIds} onValueChange={setOpenIds} className="space-y-4">
          {/* Rendered immediately, collapsed, same as the content cards below —
              no standing-in skeleton. Its rows come from buildLayoutRows(null),
              which already returns sensible manifest defaults, so there is
              nothing to swap in once pageConfigLoaded flips true unless the
              admin expands it before that fetch settles (rare, and the same
              harmless flash the content cards already accept). */}
          {isNomination && (
            <SectionCardReview
              value="page_layout"
              title="Page Layout"
              errors={pageConfigError ? [`Save: ${pageConfigError}`] : undefined}
              disabled={!pageConfigLoaded}
              addActions={
                <>
                  <Button type="button" variant="outline" size="sm" className="gap-1.5 h-7 text-xs" disabled={controlsDisabled} onClick={() => setLayoutRows(resetOrder(layoutRows))}>
                    <RotateCcw className="w-3 h-3" /> Reset order
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="gap-1.5 h-7 text-xs" disabled={controlsDisabled} onClick={() => setLayoutRows(resetVisibility(layoutRows))}>
                    <RotateCcw className="w-3 h-3" /> Reset visibility
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="gap-1.5 h-7 text-xs" disabled={controlsDisabled} onClick={clearSectionTitles}>
                    <RotateCcw className="w-3 h-3" /> Reset titles
                  </Button>
                </>
              }
            >
              <PageLayoutCard
                rows={layoutRows}
                hidden={hidden}
                activitySpeed={activitySpeed}
                disabled={controlsDisabled || !pageConfigLoaded}
                onToggle={(id, visible) => setLayoutRows(toggleVisibility(layoutRows, id, visible))}
                onReorder={setLayoutRows}
                onHiddenChange={setHidden}
                onActivitySpeedChange={setActivitySpeed}
                onTitleChange={(id, v) => setSectionTitle(id, v)}
                onSubtitleChange={(id, v) => setSectionSubtitle(id, v)}
              />
            </SectionCardReview>
          )}

          {sections.map((s) => {
            const ps = bySection[s.id] ?? { rows: [], loading: true, error: null };
            const jobState = saves.statusBySection?.[s.id];
            const jobError =
              jobState && (jobState.status === "failed" || jobState.status === "submit-failed")
                ? (jobState as { error?: string | null }).error || "Save failed"
                : null;
            const statusNode = jobState?.status === "succeeded" ? <span className="text-[11px] text-emerald-600">saved</span> : undefined;
            const failure = jobError
              ? { message: describeOpsError(undefined, jobError), clipboardText: seedErrorClipboardText(`${s.label} — save`, "Save failed", jobError) }
              : undefined;
            const sectionErrors = s.review.rowSchema ? rowErrorMessages(s.review.rowSchema, drafts[s.id] ?? []) : [];

            return (
              <div key={s.id} data-manage-section={s.id}>
                <SectionEditorCard
                  section={s}
                  value={s.id}
                  items={drafts[s.id] ?? []}
                  onChange={(next) => setSectionDraft(s.id, next)}
                  disabled={controlsDisabled}
                  status={statusNode}
                  errors={sectionErrors}
                  failure={failure}
                  attributable={s.save.attributable}
                  postAsDlogos={postAsDlogos[s.id] !== false}
                  onPostAsDlogosChange={(on) => setPostAsDlogos((p) => ({ ...p, [s.id]: !!on }))}
                  promptStored={storedPrompts[s.ai?.promptKey ?? ""]}
                  promptsLoading={promptsLoading}
                  ctx={context}
                  onApplyPastedRows={(rows) => setSectionDraft(s.id, s.review.singleItem ? rows : [...(drafts[s.id] ?? []), ...rows])}
                  phase={ps.loading ? "loading" : ps.error ? "error" : "ready"}
                  errorMessage={ps.error}
                />
              </div>
            );
          })}
        </AccordionPrimitive.Root>
    </section>
  );
}
