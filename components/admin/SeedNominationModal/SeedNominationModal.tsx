// ⚠️ RETIRED (in progress) — superseded by the new unified seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// As of the nomination page-level rollout, AdminEditButton's "Seed with AI"
// no longer uses this — it opens the new SeedingModal. The ONLY remaining call
// site is components/admin/NominationSeedingSection.tsx; once that is migrated,
// delete this file. See docs/features/seeding/playbook.md "Seeding modal rollout" + docs/archive/legacy/tech-debt-2026-02-23-audit.md
// → "Legacy seeding UI retirement".

// components/admin/SeedNominationModal/SeedNominationModal.tsx
//
// Aggregate "seed all 5 sections" modal with generate → review/edit → save flow.
//
// Step 1 (Configure): pick which sections to seed + force_regenerate.
// Step 2 (Generating): fan out mode=generate calls; populate per-section state.
// Step 3 (Review/Edit): vertical stack of section editors. Refused / skipped
//                       sections shown inline with their reason. Save All
//                       commits the (possibly edited) rows via mode=apply.
// Step 4 (Saving):     fan out mode=apply calls.
// Step 5 (Done):       success summary; close fires onSuccess for revalidation.

"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Loader2, Sparkles, SkipForward } from "lucide-react";
import { SeedModalShell, SeedingFloatingButton } from "@/components/admin/SeedModalShell";
import { PostAsDlogosToggle } from "@/components/admin/PostAsDlogosToggle";
import { Button } from "@/components/ui/button";
import { useAccessToken } from "@/hooks/useAccessToken";
import { toast } from "@/components/ui/use-toast";

import { WTMReview } from "@/components/admin/seedNomination/reviews/WTMReview";
import {
  TopicsQuestionsReview,
  type TopicQuestionRow,
} from "@/components/admin/seedNomination/reviews/TopicsQuestionsReview";
import {
  SeedCommentsReview,
  type SeedCommentRow,
} from "@/components/admin/seedNomination/reviews/SeedCommentsReview";
import { UpdatesReview, type UpdateRow } from "@/components/admin/seedNomination/reviews/UpdatesReview";
import { CatalystsReview, type CatalystRow } from "@/components/admin/seedNomination/reviews/CatalystsReview";
import {
  EmbeddedMediaReview,
  type EmbeddedMediaRow,
} from "@/components/admin/seedNomination/reviews/EmbeddedMediaReview";
import { stripDeletedRows } from "@/utils/admin/stripDeletedRows";

// ---------------------------------------------------------------------------
// Section config
// ---------------------------------------------------------------------------

type SectionId =
  | "why_this_matters"
  | "topics_questions"
  | "embedded_media"
  | "updates"
  | "catalysts"
  | "seed_comments";

interface SectionDef {
  id: SectionId;
  label: string;
  endpoint: string;
}

// Order in the modal mirrors page reading order. embedded_media ("What People
// Are Saying") sits where the old seed_comments entry used to live.
// seed_comments now generates supporter-style text comments under a pinned
// topic — separate flow, also exposed standalone in the Supporters section.
const SECTIONS: SectionDef[] = [
  { id: "why_this_matters", label: "Why This Matters", endpoint: "/api/v2/admin/seed-nomination/why-this-matters" },
  { id: "topics_questions", label: "Topics & Questions", endpoint: "/api/v2/admin/seed-nomination/topics-questions" },
  { id: "embedded_media",   label: "What People Are Saying", endpoint: "/api/v2/admin/seed-nomination/embedded-media" },
  { id: "updates",          label: "Updates", endpoint: "/api/v2/admin/seed-nomination/updates" },
  { id: "catalysts",        label: "Key Catalysts", endpoint: "/api/v2/admin/seed-nomination/catalysts" },
  { id: "seed_comments",    label: "Supporter Comments", endpoint: "/api/v2/admin/seed-nomination/seed-comments" },
];

// Per-section state machine
type GenerateStatus =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "skipped"; existingCount: number }
  | { kind: "ready"; rows: any } // any here is fine — narrowed by section.id when rendering
  | { kind: "wtm_ready"; whyThisMatters: string }
  | { kind: "error"; message: string };

type ApplyStatus =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "done"; itemsCreated: number }
  | { kind: "error"; message: string };

interface SectionState {
  generate: GenerateStatus;
  apply: ApplyStatus;
}

const initialSectionState = (): Record<SectionId, SectionState> => ({
  why_this_matters: { generate: { kind: "idle" }, apply: { kind: "idle" } },
  topics_questions: { generate: { kind: "idle" }, apply: { kind: "idle" } },
  embedded_media:   { generate: { kind: "idle" }, apply: { kind: "idle" } },
  updates:          { generate: { kind: "idle" }, apply: { kind: "idle" } },
  catalysts:        { generate: { kind: "idle" }, apply: { kind: "idle" } },
  seed_comments:    { generate: { kind: "idle" }, apply: { kind: "idle" } },
});

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export interface SeedNominationSuccessData {
  sections: Record<string, { itemsCreated: number; itemsSkipped: number; error?: string }>;
}

export interface SeedNominationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  podcastName: string;
  xHandle: string; // already formatted with @
  nomineeName?: string;
  onSuccess?: (data: SeedNominationSuccessData) => void;
}

// Three-step flow mirroring V3 SectionSeedDialog: Configure → Seeding → Review.
// Save happens inline on the Review step (per-section apply status surfaces in
// each section's header); on success the modal toasts and closes.
const STEPS = ["Configure", "Seeding", "Review"] as const;
type Step = 1 | 2 | 3;

function StepperHeader({ currentStep }: { currentStep: Step }) {
  return (
    <div className="flex items-center gap-0.5 shrink-0">
      {STEPS.map((label, i) => {
        const num = (i + 1) as Step;
        const isDone = num < currentStep;
        const isActive = num === currentStep;
        return (
          <React.Fragment key={label}>
            <div
              className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                isDone ? "text-emerald-600 dark:text-emerald-400"
                : isActive ? "text-foreground bg-gray-100 dark:bg-white/[0.06]"
                : "text-muted-foreground/40"
              }`}
            >
              {isDone ? <Check className="w-3 h-3" strokeWidth={3} /> : <span>{num}</span>}
              <span className="hidden sm:inline">{label}</span>
            </div>
            {i < STEPS.length - 1 && <div className={`w-3 h-px ${isDone ? "bg-emerald-500/40" : "bg-border"}`} />}
          </React.Fragment>
        );
      })}
    </div>
  );
}

export function SeedNominationModal({
  open, onOpenChange, podcastId, podcastName, xHandle, nomineeName, onSuccess,
}: SeedNominationModalProps) {
  const { accessToken } = useAccessToken();
  const [step, setStep] = useState<Step>(1);
  const [selected, setSelected] = useState<Set<SectionId>>(() => new Set(SECTIONS.map(s => s.id)));
  const [forceRegenerate, setForceRegenerate] = useState(false);
  const [postAsDlogos, setPostAsDlogos] = useState(true);
  const [sectionState, setSectionState] = useState<Record<SectionId, SectionState>>(initialSectionState);
  // Editable per-section drafts populated after generate.
  const [wtmDraft, setWtmDraft] = useState<string>("");
  const [topicsDraft, setTopicsDraft] = useState<TopicQuestionRow[]>([]);
  const [commentsDraft, setCommentsDraft] = useState<SeedCommentRow[]>([]);
  const [updatesDraft, setUpdatesDraft] = useState<UpdateRow[]>([]);
  const [catalystsDraft, setCatalystsDraft] = useState<CatalystRow[]>([]);
  const [mediaDraft, setMediaDraft] = useState<EmbeddedMediaRow[]>([]);
  const [minimized, setMinimized] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const startRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined);
  // Tracks whether Save All is in flight — drives footer button state and
  // disables editors while saves run. (Stays on step 3 throughout; per-section
  // apply status is surfaced inline in each section card.)
  const [isSaving, setIsSaving] = useState(false);

  // Reset when the modal opens: adjusted during render on the closed → open
  // transition, so the previous run never paints.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStep(1);
      setSelected(new Set(SECTIONS.map(s => s.id)));
      setForceRegenerate(false);
      setSectionState(initialSectionState());
      setWtmDraft("");
      setTopicsDraft([]);
      setCommentsDraft([]);
      setUpdatesDraft([]);
      setCatalystsDraft([]);
      setMediaDraft([]);
      setIsSaving(false);
      setMinimized(false);
      setElapsedMs(0);
    }
  }

  // Stop the elapsed-time ticker when the modal closes or unmounts.
  useEffect(() => {
    if (!open) clearInterval(timerRef.current);
    return () => clearInterval(timerRef.current);
  }, [open]);

  const toggleTask = useCallback((id: SectionId) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const updateGenerate = useCallback((id: SectionId, generate: GenerateStatus) => {
    setSectionState((prev) => ({ ...prev, [id]: { ...prev[id], generate } }));
  }, []);
  const updateApply = useCallback((id: SectionId, apply: ApplyStatus) => {
    setSectionState((prev) => ({ ...prev, [id]: { ...prev[id], apply } }));
  }, []);

  // -------------------------------------------------------------------------
  // Step 2: Generate
  // -------------------------------------------------------------------------

  const runGenerate = useCallback(async (sec: SectionDef) => {
    if (!accessToken) {
      updateGenerate(sec.id, { kind: "error", message: "Not authenticated" });
      return;
    }
    updateGenerate(sec.id, { kind: "running" });
    try {
      const res = await fetch(sec.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          podcast_id: podcastId,
          x_handle: xHandle,
          mode: "generate",
          force_regenerate: forceRegenerate,
          post_as_dlogos: postAsDlogos,
        }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        updateGenerate(sec.id, { kind: "error", message: payload.message || payload.error || `HTTP ${res.status}` });
        return;
      }
      const data = payload.data ?? {};
      // Skipped: existing AI-seeded rows present and force_regenerate=false.
      if (data.skipped) {
        updateGenerate(sec.id, { kind: "skipped", existingCount: data.items_skipped ?? 0 });
        return;
      }
      // WTM has its own shape (single string, not rows).
      if (sec.id === "why_this_matters") {
        const content = data.why_this_matters ?? "";
        setWtmDraft(content);
        updateGenerate(sec.id, { kind: "wtm_ready", whyThisMatters: content });
        return;
      }
      // Other sections: populate the draft state for the matching review editor.
      const rows = Array.isArray(data.rows) ? data.rows : [];
      if (sec.id === "topics_questions") setTopicsDraft(rows as TopicQuestionRow[]);
      if (sec.id === "seed_comments")    setCommentsDraft(rows as SeedCommentRow[]);
      if (sec.id === "updates")          setUpdatesDraft(rows as UpdateRow[]);
      if (sec.id === "catalysts")        setCatalystsDraft(rows as CatalystRow[]);
      if (sec.id === "embedded_media")   setMediaDraft(rows as EmbeddedMediaRow[]);
      updateGenerate(sec.id, { kind: "ready", rows });
    } catch (err) {
      updateGenerate(sec.id, { kind: "error", message: err instanceof Error ? err.message : "Network error" });
    }
  }, [accessToken, podcastId, xHandle, forceRegenerate, postAsDlogos, updateGenerate]);

  const runAllGenerate = useCallback(async () => {
    setStep(2);
    startRef.current = Date.now();
    timerRef.current = setInterval(() => setElapsedMs(Date.now() - startRef.current), 100);

    const targets = SECTIONS.filter((s) => selected.has(s.id));
    await Promise.allSettled(targets.map(runGenerate));

    clearInterval(timerRef.current);
    setElapsedMs(Date.now() - startRef.current);
    setStep(3);
  }, [selected, runGenerate]);

  // -------------------------------------------------------------------------
  // Step 4: Apply
  // -------------------------------------------------------------------------

  // Returns true if section has reviewable content for apply (ready/wtm_ready).
  const isApplicable = (id: SectionId): boolean => {
    const s = sectionState[id].generate;
    return s.kind === "ready" || s.kind === "wtm_ready";
  };

  const applySectionBody = (sec: SectionDef): Record<string, any> | null => {
    if (!isApplicable(sec.id)) return null;
    if (sec.id === "why_this_matters") {
      if (!wtmDraft.trim()) return null;
      return { mode: "apply", podcast_id: podcastId, x_handle: xHandle, why_this_matters: wtmDraft, post_as_dlogos: postAsDlogos };
    }
    const rows = stripDeletedRows(
      (sec.id === "topics_questions" ? topicsDraft :
      sec.id === "seed_comments"    ? commentsDraft :
      sec.id === "updates"          ? updatesDraft :
      sec.id === "catalysts"        ? catalystsDraft :
      sec.id === "embedded_media"   ? mediaDraft :
      []) as Array<{ _deleted?: boolean }>,
    );
    if (rows.length === 0) return null;
    return { mode: "apply", podcast_id: podcastId, x_handle: xHandle, rows, post_as_dlogos: postAsDlogos };
  };

  // Returns the per-section apply result so runAllApply can aggregate without
  // reading sectionState through a stale closure.
  const runApply = useCallback(async (sec: SectionDef): Promise<{
    id: SectionId;
    itemsCreated: number;
    error?: string;
  }> => {
    if (!accessToken) {
      const error = "Not authenticated";
      updateApply(sec.id, { kind: "error", message: error });
      return { id: sec.id, itemsCreated: 0, error };
    }
    const body = applySectionBody(sec);
    if (!body) {
      // Either not applicable (skipped/error/refused) or all rows deleted —
      // skip apply for this section.
      return { id: sec.id, itemsCreated: 0 };
    }
    updateApply(sec.id, { kind: "running" });
    try {
      const res = await fetch(sec.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify(body),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        const error = payload.message || payload.error || `HTTP ${res.status}`;
        updateApply(sec.id, { kind: "error", message: error });
        return { id: sec.id, itemsCreated: 0, error };
      }
      const itemsCreated = payload.data?.items_created ?? 0;
      updateApply(sec.id, { kind: "done", itemsCreated });
      return { id: sec.id, itemsCreated };
    } catch (err) {
      const error = err instanceof Error ? err.message : "Network error";
      updateApply(sec.id, { kind: "error", message: error });
      return { id: sec.id, itemsCreated: 0, error };
    }
  }, [accessToken, podcastId, xHandle, wtmDraft, topicsDraft, commentsDraft, updatesDraft, catalystsDraft, mediaDraft, updateApply]);

  const runAllApply = useCallback(async () => {
    setIsSaving(true);
    const applicable = SECTIONS.filter((s) => isApplicable(s.id));
    const settled = await Promise.allSettled(applicable.map(runApply));
    setIsSaving(false);

    // Aggregate results from settled promises — avoids stale sectionState.
    // Sections that aren't applicable (skipped or error in generate) get
    // surfaced from the snapshot instead.
    const sections: SeedNominationSuccessData["sections"] = {};
    let anyError = false;
    for (const result of settled) {
      if (result.status === "fulfilled") {
        const { id, itemsCreated, error } = result.value;
        sections[id] = { itemsCreated, itemsSkipped: 0, error };
        if (error) anyError = true;
      } else {
        anyError = true;
      }
    }
    for (const sec of SECTIONS) {
      if (sections[sec.id]) continue;
      const generate = sectionState[sec.id].generate;
      if (generate.kind === "skipped") {
        sections[sec.id] = { itemsCreated: 0, itemsSkipped: generate.existingCount };
      } else {
        sections[sec.id] = { itemsCreated: 0, itemsSkipped: 0 };
      }
    }
    onSuccess?.({ sections });

    // No errors → toast + close. Otherwise stay open so the admin can retry
    // failed sections (errors are visible inline per section).
    if (!anyError) {
      toast({ title: "Seeding complete" });
      onOpenChange(false);
    }
  }, [runApply, sectionState, onSuccess, onOpenChange]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  const isGenerating = step === 2;
  const hasGenError = SECTIONS.some((s) => sectionState[s.id].generate.kind === "error");
  const hasApplyError = SECTIONS.some((s) => sectionState[s.id].apply.kind === "error");

  // For step 3, count what will actually be saved.
  const reviewableCount = SECTIONS.filter((s) => isApplicable(s.id)).length;

  return (
    <>
      <SeedModalShell
        open={open}
        minimized={minimized}
        onMinimize={isGenerating || isSaving ? () => setMinimized(true) : () => onOpenChange(false)}
        className="w-full max-w-2xl max-h-[90vh]"
      >
        <div className="px-5 pt-4 pb-3 border-b border-border/50 shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-muted-foreground" />
            <div className="min-w-0">
              <p className="text-sm font-medium leading-tight">
                Seed nomination{nomineeName ? `: ${nomineeName}` : ""}
              </p>
              <p className="text-xs text-muted-foreground truncate">{podcastName}</p>
            </div>
          </div>
          <StepperHeader currentStep={step} />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          {/* ----- Step 1: Configure ----- */}
          {step === 1 && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Select sections to seed for <span className="font-medium text-foreground">{xHandle}</span> on{" "}
                <span className="font-medium text-foreground">{podcastName}</span>.
              </p>
              <div className="rounded-lg border divide-y">
                {SECTIONS.map((s) => {
                  const isSelected = selected.has(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleTask(s.id)}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-accent/40"
                    >
                      <span className={`w-4 h-4 rounded border shrink-0 flex items-center justify-center ${
                        isSelected ? "border-foreground bg-foreground" : "border-muted-foreground/30"
                      }`}>
                        {isSelected && <Check className="w-3 h-3 text-background" strokeWidth={3} />}
                      </span>
                      <span className={`text-sm ${isSelected ? "font-medium" : "text-muted-foreground"}`}>{s.label}</span>
                    </button>
                  );
                })}
              </div>
              <PostAsDlogosToggle
                value={postAsDlogos}
                onChange={setPostAsDlogos}
                label="Post authored sections as @dlogosxyz"
              />
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceRegenerate}
                  onChange={(e) => setForceRegenerate(e.target.checked)}
                  className="h-3.5 w-3.5 accent-foreground"
                />
                Force regenerate — replace existing AI-seeded rows (otherwise sections that already have seeded content are skipped).
              </label>
            </div>
          )}

          {/* ----- Step 2: Generating ----- */}
          {step === 2 && (
            <div className="space-y-2">
              {SECTIONS.map((s) => {
                const state = sectionState[s.id].generate;
                if (!selected.has(s.id)) return null;
                return (
                  <div key={s.id} className="flex items-center justify-between rounded-lg border px-4 py-2.5">
                    <span className="text-sm">{s.label}</span>
                    <span className="text-xs">
                      {state.kind === "running" && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Loader2 className="w-3 h-3 animate-spin" /> generating
                        </span>
                      )}
                      {state.kind === "ready" && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <Check className="w-3 h-3" strokeWidth={3} /> {state.rows.length} drafted
                        </span>
                      )}
                      {state.kind === "wtm_ready" && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <Check className="w-3 h-3" strokeWidth={3} /> drafted
                        </span>
                      )}
                      {state.kind === "skipped" && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground/60">
                          <SkipForward className="w-3 h-3" /> {state.existingCount} existing — skipped
                        </span>
                      )}
                      {state.kind === "error" && (
                        <span className="inline-flex items-center gap-1 text-destructive">
                          <AlertCircle className="w-3 h-3" /> {state.message}
                        </span>
                      )}
                      {state.kind === "idle" && <span className="text-muted-foreground/60">queued</span>}
                    </span>
                  </div>
                );
              })}
              <p className="pt-2 text-xs text-muted-foreground tabular-nums">{Math.round(elapsedMs / 1000)}s elapsed</p>
            </div>
          )}

          {/* ----- Step 3: Review/Edit (Save inline) ----- */}
          {step === 3 && (
            <div className="space-y-4">
              {hasGenError && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                  Some sections failed to generate. You can still review and save the ones that succeeded.
                </div>
              )}
              {SECTIONS.map((s) => {
                const state = sectionState[s.id].generate;
                const apply = sectionState[s.id].apply;
                if (!selected.has(s.id)) return null;
                return (
                  <section key={s.id} className="rounded-lg border p-3 space-y-2">
                    <header className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-medium">{s.label}</h3>
                      <div className="flex items-center gap-2">
                        {/* Save status takes precedence over generate badge once
                            an apply attempt has happened or is in flight. */}
                        {apply.kind === "running" && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Loader2 className="w-3 h-3 animate-spin" /> saving
                          </span>
                        )}
                        {apply.kind === "done" && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                            <Check className="w-3 h-3" strokeWidth={3} /> {apply.itemsCreated} saved
                          </span>
                        )}
                        {apply.kind === "error" && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-destructive">
                            <AlertCircle className="w-3 h-3" /> save failed
                          </span>
                        )}
                        {apply.kind === "idle" && <SectionStatusBadge state={state} />}
                      </div>
                    </header>
                    {/* Inline reason for non-reviewable states */}
                    {state.kind === "error" && (
                      <p className="text-xs text-destructive whitespace-pre-wrap break-words">{state.message}</p>
                    )}
                    {state.kind === "skipped" && (
                      <p className="text-xs text-muted-foreground">
                        {state.existingCount} AI-seeded row(s) already exist. Tick &ldquo;Force regenerate&rdquo; in step 1 to replace them.
                      </p>
                    )}
                    {apply.kind === "error" && (
                      <p className="text-xs text-destructive whitespace-pre-wrap break-words">{apply.message}</p>
                    )}
                    {/* Editable reviews — disabled while saving */}
                    {s.id === "why_this_matters" && state.kind === "wtm_ready" && (
                      <WTMReview value={wtmDraft} onChange={setWtmDraft} disabled={isSaving} />
                    )}
                    {s.id === "topics_questions" && state.kind === "ready" && (
                      <TopicsQuestionsReview items={topicsDraft} onChange={setTopicsDraft} disabled={isSaving} />
                    )}
                    {s.id === "seed_comments" && state.kind === "ready" && (
                      <SeedCommentsReview items={commentsDraft} onChange={setCommentsDraft} disabled={isSaving} />
                    )}
                    {s.id === "updates" && state.kind === "ready" && (
                      <UpdatesReview items={updatesDraft} onChange={setUpdatesDraft} disabled={isSaving} />
                    )}
                    {s.id === "catalysts" && state.kind === "ready" && (
                      <CatalystsReview items={catalystsDraft} onChange={setCatalystsDraft} disabled={isSaving} />
                    )}
                    {s.id === "embedded_media" && state.kind === "ready" && (
                      <EmbeddedMediaReview items={mediaDraft} onChange={setMediaDraft} disabled={isSaving} />
                    )}
                  </section>
                );
              })}
              {hasApplyError && !isSaving && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                  Save completed with errors. Fix the affected sections and tap Save All again to retry.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-border/50 shrink-0 flex items-center justify-between">
          {step === 1 && (
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button onClick={runAllGenerate} disabled={selected.size === 0} className="gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Generate {selected.size} section{selected.size === 1 ? "" : "s"}
              </Button>
            </>
          )}
          {step === 2 && (
            <>
              <Button variant="ghost" onClick={() => setMinimized(true)}>Generate in Background</Button>
              <span />
            </>
          )}
          {step === 3 && (
            <>
              <Button variant="ghost" onClick={() => setStep(1)} disabled={isSaving}>
                Back
              </Button>
              <Button onClick={runAllApply} disabled={reviewableCount === 0 || isSaving}>
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                    Saving…
                  </>
                ) : (
                  <>Save {reviewableCount} section{reviewableCount === 1 ? "" : "s"}</>
                )}
              </Button>
            </>
          )}
        </div>
      </SeedModalShell>

      {open && minimized && (
        <SeedingFloatingButton
          title="Seeding nomination"
          subtitle={podcastName}
          isRunning={isGenerating || isSaving}
          hasError={hasGenError || hasApplyError}
          onClick={() => setMinimized(false)}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function SectionStatusBadge({ state }: { state: GenerateStatus }) {
  if (state.kind === "ready") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
        <Check className="w-3 h-3" strokeWidth={3} /> {state.rows.length} drafted
      </span>
    );
  }
  if (state.kind === "wtm_ready") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
        <Check className="w-3 h-3" strokeWidth={3} /> drafted
      </span>
    );
  }
  if (state.kind === "skipped") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
        <SkipForward className="w-3 h-3" /> skipped
      </span>
    );
  }
  if (state.kind === "error") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-destructive">
        <AlertCircle className="w-3 h-3" /> failed
      </span>
    );
  }
  return null;
}