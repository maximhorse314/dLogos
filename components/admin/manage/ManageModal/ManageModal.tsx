'use client';
// components/admin/manage/ManageModal/ManageModal.tsx
//
// Full-screen Manage modal: one accordion content card per Tier-1 nomination
// section (edit rows optimistically), single Save that batches via the Phase C
// save path (useSectionSaves). Page-Layout card renders at the top (Task 7).
//
// Task 7 — EditableHeading mount-seeding fix (page title only):
// The page-title EditableHeading (custom_title) seeds local state from `value` at
// mount only. The real page_config is fetched after mount, so it is gated behind
// `pageConfigLoaded`. The PageLayoutCard itself is also rendered only after load
// (its `hidden` and `activitySpeed` come from the useManageDrafts hook's derived state).
//
// Task 8 — section title/subtitle editing will return on the layout card's pencil;
// setSectionTitle/setSectionSubtitle are kept exported from useManageDrafts for it.

import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Copy, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { FullScreenModal } from "@/components/admin/ui/primitives/FullScreenModal";
import { ModalEntityTitle } from "@/components/admin/ui/primitives/ModalEntityTitle";
import { SectionCardReview } from "@/components/admin/ui/primitives/SectionCard.Review";
import { SectionEditorCard } from "@/components/admin/ui/shared/SectionEditorCard";
import { Button } from "@/components/ui/button";
import { useAdminPromptsQuery } from "@/hooks/queries/useAdminPrompts";
import type { ModalContext, Surface } from "@/components/admin/manage/types";
import { rowErrorMessages } from "@/utils/admin/validateRows";
import { describeOpsError, seedErrorClipboardText } from "@/utils/seedErrors";
import { useManageDrafts } from "./useManageDrafts";
import { EditableHeading } from "./EditableHeading";
import { PageLayoutCard } from "./PageLayoutCard";
import { toggleVisibility, resetOrder, resetVisibility } from "./pageLayout";

export interface ManageModalProps {
  context: ModalContext;
  onClose: () => void;
  /** Page surface. Defaults to 'nomination' (the original Phase-D consumer). */
  surface?: Surface;
}

export function ManageModal({ context, onClose, surface = "nomination" }: ManageModalProps) {
  const isPodcast = surface === "podcast";
  const isSpeaker = surface === "speaker";
  // The bespoke page-title (custom_title) field and the nomination-only page-layout
  // card below are nomination-specific state (useManageDrafts' pageConfigDraft).
  // Podcast AND speaker both render their page-layout as a normal registry section
  // (page_layout / speaker_page_layout) through the generic sections.map loop instead.
  const isNomination = surface === "nomination";
  const {
    sections,
    bySection,
    drafts,
    setSectionDraft,
    postAsDlogos,
    setPostAsDlogos,
    pageConfigLoaded,
    layoutRows,
    hidden,
    activitySpeed,
    setSectionTitle,
    setSectionSubtitle,
    setLayoutRows,
    setHidden,
    setActivitySpeed,
    clearSectionTitles,
    customTitle,
    setCustomTitle,
    dirty,
    justSaved,
    reloading,
    getInvalidSections,
    save,
    saves,
  } = useManageDrafts(context, surface);

  // Active prompt rows (templates) for the per-section "Copy prompt" action. Same
  // source the SeedingModal Configure step uses; the manage modal has no prompt
  // editor of its own, only copy-to-clipboard.
  const { byKey: storedPrompts, isLoading: promptsLoading } = useAdminPromptsQuery();

  // Sections render immediately and stay COLLAPSED — their rows load quietly in
  // the background (bySection/pageConfigLoaded), and the admin expands only the
  // ones they need. Previously this auto-expanded every card the instant all
  // data finished loading, which made the whole modal jump open at once.
  const [openIds, setOpenIds] = useState<string[]>([]);

  // Track whether at least one save completed successfully so we reload on close.
  // Mirror the SeedingModal pattern: reload only when closing after a successful save,
  // never while the modal is still open or if nothing was saved.
  const savedSuccessfullyRef = useRef(false);
  useEffect(() => {
    if (saves.allDone) {
      // Check if any section saved successfully (not just noop/failed).
      const anySaved = Object.values(saves.statusBySection).some(
        (st) => st.status === "succeeded" || st.status === "noop",
      );
      if (anySaved) savedSuccessfullyRef.current = true;
    }
  }, [saves.allDone, saves.statusBySection]);

  const handleClose = () => {
    if (savedSuccessfullyRef.current) {
      window.location.reload();
    } else {
      onClose();
    }
  };

  // ── Failure surfacing ───────────────────────────────────────────────────────
  // Map a submitted id (a content section OR the synthetic "page_config") to a
  // human label, then collect every section that failed with its error text so we
  // can name them in the footer, show a copyable pill on each card, and (for
  // page_config, which has no card) a banner near the top.
  const labelForSection = (id: string): string =>
    id === "page_config"
      ? "Page layout & title"
      : sections.find((s) => s.id === id)?.label ?? id;

  const failedList = Object.entries(saves.statusBySection)
    .filter(([, st]) => st.status === "failed" || st.status === "submit-failed")
    .map(([id, st]) => ({
      id,
      label: labelForSection(id),
      error: (st as { error?: string | null }).error || "Save failed",
    }));
  const failedKey = failedList.map((f) => f.id).join(",");
  const pageConfigError = failedList.find((f) => f.id === "page_config")?.error ?? null;

  const copyText = (text: string) =>
    void navigator.clipboard?.writeText(text).then(
      () => toast.success("Copied"),
      () => toast.error("Could not copy to clipboard"),
    );
  const copyAllErrors = () =>
    copyText(failedList.map((f) => `${f.label}: ${f.error}`).join("\n"));

  // Auto-expand any section that failed so the error is visible without hunting.
  // page_config has no card of its own — it maps to the "page_layout" card, so a
  // page_config failure expands that card (where its error icon now lives). Also
  // fire ONE friendly, classified sonner (raw detail behind its Copy action) so
  // the admin gets the same actionable feedback as the seed flow.
  useEffect(() => {
    if (!failedKey) return;
    setOpenIds((prev) => {
      const add = failedList
        .map((f) => (f.id === "page_config" ? "page_layout" : f.id))
        .filter((id) => !prev.includes(id));
      return add.length ? [...prev, ...add] : prev;
    });
    // Classify off the combined failures (so a quota/rate-limit/auth/etc. signal
    // in any one of them surfaces); copy carries the full per-section detail.
    const combinedDetail = failedList.map((f) => `${f.label}: ${f.error}`).join("\n");
    const friendly = describeOpsError(undefined, combinedDetail);
    toast.error(
      failedList.length === 1 ? `${failedList[0].label} — ${friendly}` : friendly,
      { action: { label: "Copy", onClick: () => copyText(combinedDetail) } },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failedKey]);

  // "Nominee × Podcast" — no "Manage" verb (the step heading below states the
  // mode). Shares ModalEntityTitle with the Seed modal so the two headers read
  // identically. `titleText` is the plain-string step label (single-step modal,
  // not displayed, but FullScreenModalStep.title is typed as string).
  const titleText = isPodcast
    ? (context.podcast_name ?? "podcast")
    : isSpeaker
      ? (context.speaker_name ?? "speaker")
      : (context.nominee_name ?? "nomination");
  const titleNode = (
    <ModalEntityTitle
      nomineeName={isNomination ? context.nominee_name : undefined}
      podcastName={isSpeaker ? context.speaker_name : context.podcast_name}
    />
  );

  // Local "submitting" latch: flips synchronously on click so the Save button is
  // disabled the instant it's tapped (before the async submit makes
  // saves.isSaving true), preventing a double-submit in that gap. saves.isSaving
  // then takes over for the polling phase.
  const [submitting, setSubmitting] = useState(false);
  const handleSave = async () => {
    if (submitting || saves.isSaving || reloading || !dirty) return;
    // Block on invalid rows — never submit invalid data. Expand the offending
    // sections so the destructive fields + messages are visible.
    const invalid = getInvalidSections();
    if (invalid.length > 0) {
      setOpenIds((prev) => Array.from(new Set([...prev, ...invalid])));
      toast.error(
        invalid.length === 1
          ? "Fix the highlighted fields before saving."
          : `Fix the highlighted fields in ${invalid.length} sections before saving.`,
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
  // Disabled when: mid-submit, polling a save, refreshing the post-save baseline,
  // OR nothing changed to save.
  const saveDisabled = submitting || saves.isSaving || reloading || !dirty;
  // Every EDIT control (title, layout toggles/reorder/reset, content sections) must
  // also stay disabled through `reloading`, not just `saves.isSaving`: once a save's
  // job reaches "succeeded", saves.isSaving flips false immediately, but the silent
  // loadAll({silent:true}) baseline refresh it kicks off is still in flight. An edit
  // made in that window lands in `drafts`/`pageConfigDraft` and then gets silently
  // clobbered when the refresh resolves and overwrites the baseline — the classic
  // "I toggled it on, saved, and it came back off" report. Gating on both closes
  // that window.
  const controlsDisabled = saves.isSaving || reloading;

  // Footer status — "Saved" shows ONLY on genuine, fully-clean success and only
  // while there's nothing new to save. Failures and poll errors are surfaced
  // honestly instead of being masked as success.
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
        <span className="truncate">
          Failed: {failedList.map((f) => f.label).join(", ")}
        </span>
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

  // The Save button stays "Save changes" after a save — disabled (nothing to
  // save) until the next edit re-enables it (useManageDrafts reloads the baseline
  // post-save so `dirty` resets). The admin can keep editing without leaving.
  const footer = {
    secondary: { label: "Close", onClick: handleClose, variant: "ghost" as const, disabled: saves.isSaving || submitting },
    status: footerStatus,
    primary: {
      label: "Save changes",
      onClick: () => void handleSave(),
      disabled: saveDisabled,
    },
  };

  return (
    <FullScreenModal
      open
      onClose={handleClose}
      title={titleNode}
      closeBlocked={saves.isSaving}
      closeBlockedMessage="Saving changes…"
      steps={[{ id: "manage", title: titleText, footer }]}
      currentStepIndex={0}
    >
      <div className="flex-1 min-h-0 overflow-auto">
        <div className="max-w-3xl mx-auto px-4 sm:px-8 py-10 space-y-4">
          {/* Intro heading — mirrors the seeding modal's Configure step. */}
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold tracking-tight">
              {isPodcast ? "Manage content" : "Manage this page"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {isNomination
                ? "Edit each section's content and the page layout. Everything saves together."
                : "Edit each section's content. Everything saves together."}
            </p>
          </div>
          {/* Editable page title (custom_title) — click to override the page's
              main heading. Nomination-only (podcast/speaker have no custom_title
              column). Gated on load so EditableHeading seeds from the live value. */}
          {isNomination && pageConfigLoaded && (
            <div className="rounded-xl border bg-card px-5 py-4">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
                Page title
              </p>
              <EditableHeading
                value={customTitle ?? undefined}
                placeholder={`Get ${context.nominee_name ?? "this guest"} on ${context.podcast_name ?? "the podcast"}`}
                onChange={setCustomTitle}
                disabled={controlsDisabled}
              />
            </div>
          )}

          <AccordionPrimitive.Root
            type="multiple"
            value={openIds}
            onValueChange={setOpenIds}
            className="space-y-4"
          >
            {/* The Page-Layout card needs the loaded page_config (order/visibility/
                speed), so it shows a skeleton until that resolves. The content
                section cards below render immediately (collapsed) with section.label
                as their title, and their bodies show row skeletons until the rows arrive. */}
            {isNomination && !pageConfigLoaded && <SkeletonCard key="skeleton-page_layout" />}

            {/* Page-Layout card — nomination-only bespoke state (podcast/speaker's
                page-layout is a normal registry section rendered in sections.map
                below instead). Rendered as a collapsible SectionCardReview accordion
                item so it collapses/expands like the other section cards; reset
                buttons live in its footer bar (addActions), matching the other
                sections. */}
            {isNomination && pageConfigLoaded && (
              <SectionCardReview
                value="page_layout"
                title="Page Layout"
                errors={pageConfigError ? [`Save: ${pageConfigError}`] : undefined}
                addActions={
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5 h-7 text-xs"
                      disabled={controlsDisabled}
                      onClick={() => setLayoutRows(resetOrder(layoutRows))}
                    >
                      <RotateCcw className="w-3 h-3" /> Reset order
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5 h-7 text-xs"
                      disabled={controlsDisabled}
                      onClick={() => setLayoutRows(resetVisibility(layoutRows))}
                    >
                      <RotateCcw className="w-3 h-3" /> Reset visibility
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5 h-7 text-xs"
                      disabled={controlsDisabled}
                      onClick={clearSectionTitles}
                    >
                      <RotateCcw className="w-3 h-3" /> Reset titles
                    </Button>
                  </>
                }
              >
                <PageLayoutCard
                  rows={layoutRows}
                  hidden={hidden}
                  activitySpeed={activitySpeed}
                  disabled={controlsDisabled}
                  onToggle={(id, visible) =>
                    setLayoutRows(toggleVisibility(layoutRows, id, visible))
                  }
                  onReorder={setLayoutRows}
                  onHiddenChange={setHidden}
                  onActivitySpeedChange={setActivitySpeed}
                  // Layout row id IS the page_config section id — no bridge needed.
                  onTitleChange={(id, v) => setSectionTitle(id, v)}
                  onSubtitleChange={(id, v) => setSectionSubtitle(id, v)}
                />
              </SectionCardReview>
            )}

            {/* Content cards — rendered immediately (during load), collapsed until
                their data is in (see the auto-expand effect). Title is section.label
                (plain text, not editable; title/subtitle editing moves to the layout
                card's pencil in Task 8). */}
            {sections.map((s) => {
                const ps = bySection[s.id] ?? { rows: [], loading: true, error: null };
                const jobState = saves.statusBySection?.[s.id];
                const jobError =
                  jobState && (jobState.status === "failed" || jobState.status === "submit-failed")
                    ? (jobState as { error?: string | null }).error || "Save failed"
                    : null;
                const statusNode =
                  jobState?.status === "succeeded" ? (
                    <span className="text-[11px] text-emerald-600">saved</span>
                  ) : undefined;
                // Save failure → the shared copy-error button (hover = friendly
                // reason, click = copy detail), identical to the seed Review step.
                const failure = jobError
                  ? {
                      message: describeOpsError(undefined, jobError),
                      clipboardText: seedErrorClipboardText(`${s.label} — save`, "Save failed", jobError),
                    }
                  : undefined;
                // The info icon is now ONLY for live zod row errors (hover = list
                // incl. row numbers, click = copy), so errors on a collapsed/
                // paginated row stay discoverable. Save failures go through
                // `failure` above.
                const sectionErrors = s.review.rowSchema
                  ? rowErrorMessages(s.review.rowSchema, drafts[s.id] ?? [])
                  : [];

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
                      onApplyPastedRows={(rows) =>
                        setSectionDraft(
                          s.id,
                          s.review.singleItem ? rows : [...(drafts[s.id] ?? []), ...rows],
                        )
                      }
                      phase={ps.loading ? "loading" : ps.error ? "error" : "ready"}
                      errorMessage={ps.error}
                    />
                  </div>
                );
              })}
          </AccordionPrimitive.Root>
        </div>
      </div>
    </FullScreenModal>
  );
}

// Nearest scrollable ancestor (the modal body), so we can position precisely
// rather than rely on scrollIntoView's coarse start/center.
// A whole-card skeleton shown before page_config resolves — mimics the
// collapsed SectionCardReview header so the modal has structure immediately.
function SkeletonCard() {
  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-4">
        <div className="h-4 w-40 rounded bg-muted animate-pulse" />
        <div className="ml-auto h-4 w-4 rounded bg-muted animate-pulse" />
      </div>
    </div>
  );
}

