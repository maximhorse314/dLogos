// components/admin/seeding/useSeedingFlow.ts
//
// All state + handlers for the SeedingModal three-step flow (configure →
// generate → review/save). Extracted from the component so the modal file is
// pure presentation: it calls useSeedingFlow(props), destructures, and renders.
//
// On save success, callers reload via handleClose (window.location.reload()).
// No onSuccess callback; caller pages don't track save state.

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAccessToken } from '@/hooks/useAccessToken';
import { SECTIONS_BY_SURFACE } from '@/components/admin/sections/registry';
import { useSeedRunner } from '@/hooks/queries/useSeedRunner';
import { toSeedClientContext } from '@/components/admin/seeding/seedClient';
import { useSectionSaves } from '@/hooks/queries/useSectionSaves';
import { useAdminPromptsQuery, useSavePromptMutation } from '@/hooks/queries/useAdminPrompts';
import { findMissingDeclaredVars } from '@/components/admin/seeding/promptVars';
import { promptRegistry, isPromptKey } from '@/constants/ai_prompt_registry';
import { getAdapter } from '@/components/admin/sections/sectionAdapters';
import { deriveOpsQueue, makeTempId } from '@/utils/admin/saveTargets/opsQueue';
import { findInvalidSections, isBlankRow } from '@/utils/admin/validateRows';
import { describeSeedError, seedErrorClipboardText } from '@/utils/seedErrors';
import { copyText } from '@/utils/clipboard';
// TODO(Phase 7): remove with utils/ai/* legacy stack
// import { assembleFullPrompt, type RenderedPrompt } from '@/utils/ai/assembleFullPrompt';
// import { PARSER_SPECS, inferParserSection } from '@/utils/ai/parsers';
// import { fillTemplate } from '@/utils/ai/templates';
// import type { ApplyMode } from '@/components/admin/manage/paste/PasteFromClaudeDrawer';
import { defaultModelFor } from '@/constants/aiModels';
import type { Provider } from '@/constants/aiModels';
import { DEFAULT_PROVIDER } from '@/constants/providers';
import { toolsForProvider, toolIdsFromMarkers, markersFromToolIds, type SeedToolId } from '@/constants/seedTools';
import type {
  ModalContext, ManageSection, Surface, ProviderName,
} from '@/components/admin/manage/types';

export type Step = 1 | 2 | 3;

/** A background-job section's run (`section.job`): started once, never polled. */
export type JobRunStatus =
  | { kind: 'running' }
  | { kind: 'started' }
  | { kind: 'error'; message: string; detail?: string };

export type EditState = {
  draftUser: string;
  draftSystem: string;
  draftProvider: ProviderName;
  draftModel: string;
  draftTools: SeedToolId[];
  saving: boolean;
  savedAt: number | null;
};

export type SeedingModalProps = {
  surface: Surface;
  context: ModalContext;
  initialSelected?: string[];
  onOpenChange: (open: boolean) => void;
};

export function useSeedingFlow(props: SeedingModalProps) {
  const accessTokenState = useAccessToken();
  const { accessToken } = accessTokenState;

  // Seed flow only handles GENERATABLE sections (an `ai` slot) and background-job
  // sections (a `job` slot: started on Generate, nothing to review). Manage-only
  // sections (e.g. the podcast page_layout card) are excluded here; they appear
  // only in the Manage modal.
  const sections = useMemo(
    () => SECTIONS_BY_SURFACE[props.surface].filter((s) => !s.disabled && (!!s.ai || !!s.job)),
    [props.surface],
  );

  const runner = useSeedRunner({
    surface: props.surface,
    sectionIds: useMemo(() => sections.filter((s) => s.ai).map((s) => s.id), [sections]),
    resultToRows: useCallback((id: string, r: unknown) => getAdapter(id).resultToRows(r), []),
  });

  const sectionSaves = useSectionSaves(accessToken ?? '');
  const { submit: submitSaves } = sectionSaves;

  const [step, setStep] = useState<Step>(1);
  const [selected, setSelected] = useState<Set<string>>(() => {
    if (props.initialSelected?.length) return new Set(props.initialSelected);
    return new Set(sections.filter((s) => s.defaultSelected !== false).map((s) => s.id));
  });
  const [postAsDlogos, setPostAsDlogos] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, unknown[]>>({});
  // Originals: the rows as they came out of generation (before any review edits).
  // Used by deriveOpsQueue to diff against the current drafts at save time.
  const [originals, setOriginals] = useState<Record<string, unknown[]>>({});
  // Flips true once the save has been submitted (even if still in flight).
  const [hasSubmittedSave, setHasSubmittedSave] = useState(false);
  // Synchronous in-flight guard for runAllApply. A ref (not state) so it flips
  // before any re-render — the React state update via setHasSubmittedSave is
  // async/batched and would be stale during the brief POST round-trip, allowing
  // a second rapid call to slip through. The ref is the definitive lock;
  // hasSubmittedSave (state) drives the UI (Save button disabled).
  const submitInFlight = useRef(false);

  // Prompt editor state — sourced from the live query cache
  const { byKey: storedPrompts, isLoading: promptsLoading } = useAdminPromptsQuery();
  const savePrompt = useSavePromptMutation();
  const [edits, setEdits] = useState<Record<string, EditState>>({});
  const [openAccordionId, setOpenAccordionId] = useState<string>('');
  // Per-section setup inputs that get merged into the modal context at
  // generate time (e.g. episode_breakdown needs an episode title + transcript
  // injected into the prompt). Keyed by section id.
  const [sectionInputs, setSectionInputs] = useState<Record<string, Record<string, string>>>({});
  // Background-job sections' runs, keyed by section id (see JobRunStatus).
  const [jobStatus, setJobStatus] = useState<Record<string, JobRunStatus>>({});
  const startedJobCount = Object.values(jobStatus).filter((j) => j.kind === 'started').length;
  // TODO(Phase 7): remove with utils/ai/* legacy stack
  // Per-section rendered prompt echoed back from /ai/generate. Used by the
  // "Paste from Claude" button to copy a fully-resolved prompt to clipboard.
  // const [renderedPrompts, setRenderedPrompts] = useState<Record<string, RenderedPrompt>>({});
  // Per-section paste drawer visibility. Keyed by section id; absent or
  // `{ open: false }` = closed. The drawer owns its own pasted-text /
  // processing / error state internally — only `open` lives in the parent.
  // const [pasteDrawers, setPasteDrawers] = useState<Record<string, { open: boolean }>>({});
  // Controlled value for the review-step accordion. Initialised when step 3
  // opens with all selected sections expanded; collapsed (set to []) when
  // the user clicks Save so the saving/saved/failed pill is the only thing
  // surfacing in each section's row.
  const [reviewOpenIds, setReviewOpenIds] = useState<string[]>([]);
  // Flips true the first time the admin taps Generate. Once flipped, the
  // modal cannot be dismissed until the save promise resolves — even if the
  // admin uses Back to bounce to step 1 (where Cancel would otherwise
  // dismiss). Stays true after saveCompleted; that's fine, every close path
  // re-routes through handleClose at that point.
  const [hasInitiatedGenerate, setHasInitiatedGenerate] = useState(false);

  // Derive from runner
  const sectionState = runner.jobs;
  // isSaving = either the batch-generate runner is still saving (legacy path
  // shouldn't fire), or the new section-saves hook is in flight.
  const isSaving = runner.isSaving || sectionSaves.isSaving;

  // Reset on mount (replaces the old useState initializer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { runner.resetJobs(); }, [runner.resetJobs]);

  const updateSectionInput = useCallback((sectionId: string, key: string, value: string) => {
    setSectionInputs((prev) => ({
      ...prev,
      [sectionId]: { ...(prev[sectionId] ?? {}), [key]: value },
    }));
  }, []);

  // Per-save counts — drive the "done" footer summary after the save
  // resolves. Derived from the new sectionSaves statusBySection.
  const { statusBySection } = sectionSaves;
  const savedCount = sections.reduce(
    (n, s) => {
      const st = statusBySection[s.id];
      return (st && (st.status === 'succeeded' || st.status === 'noop')) ? n + 1 : n;
    },
    0,
  );
  const failedCount = sections.reduce(
    (n, s) => {
      const st = statusBySection[s.id];
      // Count both poll-level failures and POST-level (submit-failed) failures
      return (st && (st.status === 'failed' || st.status === 'submit-failed')) ? n + 1 : n;
    },
    0,
  );
  const anySaved = savedCount > 0;

  // saveCompleted: once hasSubmittedSave is true and allDone is true, we're done.
  const saveCompleted = hasSubmittedSave && sectionSaves.allDone;

  // Closing the modal post-save reloads the page when at least one section
  // saved (so the surface picks up the new content); a fully-failed run
  // just dismisses without a reload so the admin can retry without losing
  // state on the underlying page.
  const handleClose = useCallback(() => {
    // A started background job (the featured episode) has written too.
    if ((saveCompleted && anySaved) || startedJobCount > 0) {
      window.location.reload();
    } else {
      props.onOpenChange(false);
    }
  }, [saveCompleted, anySaved, startedJobCount, props]);

  // How many selected sections actually have content to save (generated OK).
  const reviewableCount = sections.filter(
    (s) => selected.has(s.id) && sectionState[s.id]?.generate.kind === 'ready',
  ).length;

  // Modal close is blocked from the moment Generate is tapped until the
  // save is complete — regardless of the current step. This covers
  // step 2 (generating), step 3 review (drafts editable), step 3 saving,
  // and the edge case where the admin uses Back to bounce from step 3 to
  // step 1 between Generate and Save.
  //
  // EXCEPTION: if every section failed to generate (nothing left to save) on
  // the review step, don't trap the admin — allow closing. Otherwise a fully
  // failed run leaves Save disabled AND close blocked = stuck.
  const nothingToSave = step === 3 && reviewableCount === 0;
  const closeBlocked = hasInitiatedGenerate && !(hasSubmittedSave && sectionSaves.allDone) && !nothingToSave;

  // Tooltip body shown on the shell's close button when `closeBlocked` is
  // true. Picks the most specific message based on which leg of the flow
  // is currently in flight (step 2 = generating, step 3 with isSaving =
  // mid-save, step 3 review = draft editable but Generate already fired).
  const closeBlockedMessage = step === 2
    ? 'Generation in progress — cannot close'
    : isSaving
      ? 'Saving — cannot close'
      : 'Save the seed first — closing is disabled until then';

  // Setup validation — registry-driven. Any selected section whose
  // `validateSetup` returns a non-null error blocks Generate; the first error is
  // the Generate button's tooltip.
  const missingSetupMessage = useMemo(() => {
    for (const s of sections) {
      const validate = s.ai?.validateSetup ?? s.job?.validateSetup;
      if (!selected.has(s.id) || !validate) continue;
      const err = validate(sectionInputs[s.id] ?? {}, props.context);
      if (err) return `${s.label}: ${err}`;
    }
    return null;
  }, [sections, selected, sectionInputs, props.context]);
  const hasMissingSetup = missingSetupMessage !== null;

  // Seed the editor draft for the open section. If the prompt row exists, seed from
  // it; if the fetch has settled with NO row for this key, seed an empty draft so the
  // admin can author + create it on save (upsert). Wait while the fetch is in flight.
  useEffect(() => {
    if (!openAccordionId) return;
    const section = sections.find((s) => s.id === openAccordionId);
    const promptKey = section?.ai?.promptKey;
    if (!promptKey) return;
    const stored = storedPrompts[promptKey];
    if (!stored && promptsLoading) return; // still loading — don't seed an empty draft yet
    setEdits((prev) => (prev[openAccordionId] ? prev : {
      ...prev,
      [openAccordionId]: stored
        ? {
            draftUser: stored.user_prompt ?? '',
            draftSystem: stored.system_prompt ?? '',
            draftProvider: stored.provider,
            draftModel: stored.model ?? defaultModelFor(stored.provider as Provider),
            draftTools: toolIdsFromMarkers(stored.tools),
            saving: false,
            savedAt: null,
          }
        : {
            // Not found → empty draft; Save creates the row (version 1, active).
            // Provider defaults to DEFAULT_PROVIDER so a brand-new prompt starts on
            // the same provider a provider-less row would generate on in ops-runner.
            draftUser: '',
            draftSystem: '',
            draftProvider: DEFAULT_PROVIDER,
            draftModel: defaultModelFor(DEFAULT_PROVIDER),
            draftTools: [],
            saving: false,
            savedAt: null,
          },
    }));
  }, [openAccordionId, storedPrompts, sections, promptsLoading]);

  // Initialise per-section postAsDlogos defaults to true for attributable sections
  useEffect(() => {
    setPostAsDlogos((prev) => {
      const next = { ...prev };
      for (const s of sections) if (s.save.attributable && !(s.id in next)) next[s.id] = true;
      return next;
    });
  }, [sections]);

  const updateEdit = useCallback((sectionId: string, patch: Partial<EditState>) => {
    setEdits((prev) => {
      const cur = prev[sectionId];
      if (!cur) return prev;
      const merged = { ...cur, ...patch };
      // When the provider changes, reset draftModel to the new provider's default
      // (unless the caller also explicitly set draftModel in the same patch) and
      // drop any tools the new provider doesn't support.
      if (patch.draftProvider && patch.draftProvider !== cur.draftProvider) {
        if (!('draftModel' in patch)) merged.draftModel = defaultModelFor(patch.draftProvider as Provider);
        const supported = new Set(toolsForProvider(patch.draftProvider).map((t) => t.id));
        merged.draftTools = merged.draftTools.filter((id) => supported.has(id));
      }
      return { ...prev, [sectionId]: merged };
    });
  }, []);

  // Persist edits. system/user prompt + provider save to the active row in place
  // (no versioning) via the mutation; its onSuccess reconciles the query cache, so
  // storedPrompts re-derives. Blocks the save if a declared variable is missing.
  const handleSavePromptEdits = useCallback(async (sectionId: string) => {
    const section = sections.find((s) => s.id === sectionId);
    const promptKey = section?.ai?.promptKey;
    const stored = promptKey ? storedPrompts[promptKey] : undefined;
    const e = edits[sectionId];
    if (!promptKey || !e) return; // `stored` may be absent — Save then CREATES the row.

    // Declared vars come from the registry even when there's no DB row yet.
    const declaredVars =
      stored?.declared_vars ?? (isPromptKey(promptKey) ? promptRegistry[promptKey].declaredVars : []);
    const missing = findMissingDeclaredVars(declaredVars, e.draftSystem, e.draftUser);
    if (missing.length > 0) {
      toast.error(
        `Prompt is missing required variable${missing.length > 1 ? 's' : ''}: ` +
          missing.map((v) => `{{${v}}}`).join(', '),
      );
      return;
    }

    updateEdit(sectionId, { saving: true });
    try {
      await savePrompt.mutateAsync({
        key: promptKey,
        patch: {
          system_prompt: e.draftSystem,
          user_prompt: e.draftUser,
          provider: e.draftProvider,
          model: e.draftModel,
          tools: markersFromToolIds(e.draftTools),
        },
      });
      updateEdit(sectionId, { saving: false, savedAt: Date.now() });
      toast.success(`${section?.label ?? 'Prompt'} saved`);
      setOpenAccordionId('');
    } catch (err) {
      updateEdit(sectionId, { saving: false });
      toast.error(`Save failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  }, [sections, storedPrompts, edits, savePrompt, updateEdit]);

  // Admin-facing error toast: shows the informative reason (out-of-credits,
  // rate-limit, the concrete detail, …) and a Copy button that reliably copies
  // the full label+message+detail with success/failure feedback.
  const toastSeedError = useCallback((label: string, message?: string, detail?: string) => {
    toast.error(`${label}: ${describeSeedError(message, detail)}`, {
      duration: 12000,
      action: {
        label: 'Copy',
        onClick: () => {
          void copyText(seedErrorClipboardText(label, message, detail)).then((ok) =>
            ok ? toast.success('Error copied') : toast.error('Could not copy to clipboard'),
          );
        },
      },
    });
  }, []);

  const runAllGenerate = useCallback(async () => {
    if (!accessToken) { toast.error('Not authenticated'); return; }
    setHasInitiatedGenerate(true);
    setStep(2);
    const targets = sections.filter((s) => selected.has(s.id) && s.ai);
    const jobTargets = sections.filter((s) => selected.has(s.id) && s.job);
    const ctx = toSeedClientContext(props.context);
    // Background jobs start alongside generation; each is fired once and then only
    // reported (never polled) — its result lands on the page by itself.
    const startJobs = Promise.all(
      jobTargets.map(async (s) => {
        setJobStatus((prev) => ({ ...prev, [s.id]: { kind: 'running' } }));
        try {
          await s.job!.start(sectionInputs[s.id] ?? {}, props.context, { accessToken });
          setJobStatus((prev) => ({ ...prev, [s.id]: { kind: 'started' } }));
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          const detail = err && typeof err === 'object' && 'detail' in err ? String((err as { detail?: unknown }).detail ?? '') : undefined;
          setJobStatus((prev) => ({ ...prev, [s.id]: { kind: 'error', message, detail } }));
          toastSeedError(s.label, message, detail);
        }
      }),
    );
    const [outcomes] = await Promise.all([
      targets.length > 0 ? runner.runGenerate(targets.map((s) => ({ sectionId: s.id, ctx, accessToken }))) : Promise.resolve([]),
      startJobs,
    ]);
    // Stamp _tempId on generated rows that have no existing id so
    // deriveOpsQueue can classify them as inserts at save time.
    setDrafts((prev) => {
      const next = { ...prev };
      for (const o of outcomes) {
        if (o.ok) {
          next[o.key] = (o.result.rows as Array<Record<string, unknown>>).map((r) =>
            r.id ? r : { ...r, _tempId: makeTempId() },
          );
        }
      }
      return next;
    });
    // Originals = empty (nothing is in the DB yet for AI-generated content).
    // deriveOpsQueue([], draftsWithTempIds) → all rows go to inserts.
    setOriginals((prev) => {
      const next = { ...prev };
      for (const o of outcomes) if (o.ok) next[o.key] = [];
      return next;
    });
    for (const o of outcomes) {
      if (!o.ok) {
        const label = sections.find((s) => s.id === o.key)?.label ?? o.key;
        toastSeedError(label, o.error, o.detail);
      }
    }
    // Open only the sections that generated successfully; failed ones stay
    // collapsed (ReviewStep makes them non-expandable — nothing to review).
    setReviewOpenIds(outcomes.filter((o) => o.ok).map((o) => o.key));
    setStep(3);
    // Depend on the individual primitive fields, not `props.context` itself —
    // AdminEditButton passes a fresh inline object literal on every render, so
    // depending on the object reference would invalidate this callback (and
    // break memoization) on every parent re-render, not just on real context changes.
  }, [
    accessToken, sections, selected, sectionInputs, runner.runGenerate, toastSeedError,
    props.context.podcast_id, props.context.x_handle, props.context.profile_id, props.context.profile_slug,
  ]);

  const runAllApply = useCallback(async () => {
    // Guard: synchronous in-flight check via ref. A double-click that fires before
    // React re-renders (before the state-derived isSaving / hasSubmittedSave updates)
    // would slip past a pure-state guard. The ref flips synchronously so the second
    // call is blocked immediately (Finding 2).
    if (submitInFlight.current) return;
    submitInFlight.current = true;
    if (!accessToken) return;
    setReviewOpenIds([]);
    const ctx = toSeedClientContext(props.context);
    const targets = sections.filter(
      (s) => selected.has(s.id) && sectionState[s.id]?.generate.kind === 'ready',
    );
    if (targets.length === 0) { toast('Nothing to save'); return; }

    // Block on invalid rows — never submit invalid data. Re-expand the offending
    // sections so their destructive fields + messages are visible.
    const invalid = findInvalidSections(
      targets.map((s) => ({ id: s.id, rowSchema: s.review?.rowSchema })),
      Object.fromEntries(targets.map((s) => [s.id, drafts[s.id] ?? []])),
    );
    if (invalid.length > 0) {
      submitInFlight.current = false;
      setReviewOpenIds(invalid);
      toast.error(
        invalid.length === 1
          ? 'Fix the highlighted fields before saving.'
          : `Fix the highlighted fields in ${invalid.length} sections before saving.`,
      );
      return;
    }

    // Compute per-section OpsQueues by diffing originals against current drafts.
    // Pass orderField from the section's save config so ordered sections get
    // positional order stamped onto rows before diffing (fixes Finding 1).
    const inputs = targets.map((s) => {
      const rowSchema = s.review?.rowSchema;
      return {
        sectionId: s.id,
        queue: deriveOpsQueue(
          (originals[s.id] ?? []) as { id?: string; _tempId?: string; _deleted?: boolean }[],
          (drafts[s.id] ?? []) as { id?: string; _tempId?: string; _deleted?: boolean }[],
          {
            ...(s.save.orderField ? { orderField: s.save.orderField } : {}),
            // Drop blank/unstarted new rows (consistent with getRowErrors + the gate).
            ...(rowSchema ? { isBlankInsert: (row: { id?: string }) => isBlankRow(rowSchema, row) } : {}),
          },
        ),
        postAsDlogos: postAsDlogos[s.id] !== false,
        ctx,
      };
    });

    setHasSubmittedSave(true);
    try {
      // submit uses Promise.allSettled internally — it no longer throws on partial
      // failure; instead, failed sections are recorded as "submit-failed" in
      // statusBySection. We surface failures via the useEffect below. A top-level
      // throw from submitSaves is unexpected but handled in the catch block.
      await submitSaves(inputs);
    } catch (err) {
      // submitSaves threw an unexpected top-level error (should be rare now that
      // it uses allSettled internally). Reset hasSubmittedSave so Save is
      // re-enabled and the modal can be closed.
      setHasSubmittedSave(false);
      const message = err instanceof Error ? err.message : String(err);
      toastSeedError('Save failed', message);
    } finally {
      // Always release the synchronous in-flight lock so the button is
      // unblocked when the user is allowed to retry (e.g. after a full error,
      // hasSubmittedSave is reset to false above; after success, saveCompleted
      // becomes true and the Save button is no longer shown anyway).
      submitInFlight.current = false;
    }

    // After allSettled completes, submit-failed sections are surfaced via the
    // useEffect below that watches sectionSaves.statusBySection.
    // See the comment on runAllGenerate's deps — primitive fields, not the
    // `props.context` object reference.
  }, [
    accessToken, sections, selected, sectionState, originals, drafts, postAsDlogos,
    submitSaves, toastSeedError,
    props.context.podcast_id, props.context.x_handle, props.context.profile_id, props.context.profile_slug,
  ]);

  // Surface submit-failed sections via toast so the admin isn't left guessing.
  // This fires once per section when its status transitions to "submit-failed".
  // Per-section polled failures show as error pills in the review step (existing
  // behavior); only the POST-level failures need an out-of-band toast.
  const { statusBySection: sectionSaveStatusForToast } = sectionSaves;
  useEffect(() => {
    if (!hasSubmittedSave) return;
    for (const [sectionId, state] of Object.entries(sectionSaveStatusForToast)) {
      if (state.status === 'submit-failed') {
        const label = sections.find((s) => s.id === sectionId)?.label ?? sectionId;
        toastSeedError(label, 'Submit failed', (state as { status: 'submit-failed'; error: string }).error);
      }
    }
    // We intentionally include sectionSaveStatusForToast in deps so this fires
    // each time the status map updates. The toast dedup (firing per transition)
    // is handled naturally: submit-failed entries don't change once set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionSaveStatusForToast, hasSubmittedSave]);

  // Surface a save-poll GIVE-UP (the status check kept failing) the same way the
  // Manage modal does — otherwise the spinner just stops with no explanation and
  // the admin is left guessing whether the save landed. Fires once when pollError
  // is set (it stays set until the next submit), so no dedup needed.
  const { pollError: savePollError } = sectionSaves;
  useEffect(() => {
    if (savePollError && hasSubmittedSave) toast.error(savePollError);
  }, [savePollError, hasSubmittedSave]);

  // TODO(Phase 7): remove with utils/ai/* legacy stack
  // Client-side prompt renderer used as a fallback when /ai/generate didn't
  // attach a rendered_prompt (e.g. the request errored before render). Server-
  // hydrated vars are left as {{placeholders}} for the admin to fill manually.
  // const clientSideRender = useCallback((s: ManageSection): RenderedPrompt => {
  //   if (!s.ai) return { system: '', user: '', output: '' };
  //   const stored = storedPrompts[s.ai.promptKey];
  //   if (!stored) return { system: '', user: '', output: '' };
  //   const partialVars = s.ai.variables(props.context);
  //   return {
  //     system: stored.system_prompt ?? '',
  //     user: fillTemplate(stored.user_prompt ?? '', partialVars),
  //     output: stored.output_structure ?? '',
  //   };
  // }, [storedPrompts, props.context]);

  // TODO(Phase 7): remove with utils/ai/* legacy stack
  // Paste-from-Claude tap: opens the drawer for this section. The drawer
  // itself handles the clipboard copy of the assembled prompt and all the
  // pasted-text / processing / error state internally — see
  // PasteFromClaudeDrawer.
  // const handlePasteClick = useCallback((s: ManageSection) => {
  //   setPasteDrawers((prev) => ({ ...prev, [s.id]: { open: true } }));
  // }, []);

  // TODO(Phase 7): remove with utils/ai/* legacy stack
  // const setPasteDrawerOpen = useCallback((sectionId: string, open: boolean) => {
  //   setPasteDrawers((prev) => ({ ...prev, [sectionId]: { open } }));
  // }, []);

  // TODO(Phase 7): remove with utils/ai/* legacy stack
  // Called by the drawer once the pasted text has parsed cleanly. Merges
  // the parsed rows into the section's draft (replace or append based on
  // the drawer's toggle) and bumps the section into 'ready' state so the
  // review component renders and Save picks it up — even if the generate
  // step had errored and never produced rows of its own.
  // const handleApplyPastedRows = useCallback((s: ManageSection, rows: unknown[], mode: ApplyMode) => {
  //   setDrafts((prev) => {
  //     const existing = prev[s.id] ?? [];
  //     const next = mode === 'replace' ? rows : [...existing, ...rows];
  //     return { ...prev, [s.id]: next };
  //   });
  //   updateGenerate(s.id, { kind: 'ready', rows });
  // }, [updateGenerate]);

  // TODO(Phase 7): remove with utils/ai/* legacy stack
  // Resolve the parser spec for a section. Falls back from the section's
  // explicit parserSection to one inferred from the prompt key.
  // const parserSpecFor = useCallback((s: ManageSection) => {
  //   const sectionKey = s.ai?.parserSection ?? (s.ai?.promptKey ? inferParserSection(s.ai.promptKey) : '');
  //   return PARSER_SPECS[sectionKey];
  // }, []);

  // TODO(Phase 7): remove with utils/ai/* legacy stack
  // Build the assembled prompt for a section so the drawer can copy it to
  // the clipboard when it opens. Falls back to a client-side render when
  // /ai/generate hasn't echoed back a rendered_prompt (e.g. the request
  // errored before render).
  // const assembledPromptFor = useCallback((s: ManageSection): string => {
  //   const rp = renderedPrompts[s.id] ?? clientSideRender(s);
  //   return assembleFullPrompt(rp);
  // }, [renderedPrompts, clientSideRender]);

  // Footer Add: applies one of the section's addActions to drafts. Also
  // ensures the section is in 'ready' state so the review component renders.
  // Stamps _tempId on any row that has neither `id` nor `_tempId` so
  // deriveOpsQueue correctly classifies it as an insert (Finding 2).
  const handleFooterAdd = useCallback((s: ManageSection, apply: (current: unknown[], ctx: ModalContext) => unknown[]) => {
    setDrafts((prev) => {
      // Do NOT stamp _tempId here: a freshly-added row must stay marker-less so
      // RowListEditor renders it in the "New (unsaved)" dashed block (generated
      // rows already carry _tempId and count as established). It's still an insert
      // at save time — deriveOpsQueue classifies any id-less row as an insert.
      return { ...prev, [s.id]: apply(prev[s.id] ?? [], props.context) };
    });
    if (sectionState[s.id]?.generate.kind !== 'ready') {
      runner.markGenerated(s.id, []);
    }
  }, [props.context, sectionState, runner.markGenerated]);

  // The shell's onClose callback. Routes through handleClose (which may
  // reload the page) when the save promise has resolved successfully on
  // step 3; otherwise just dismisses normally. The shell already gates
  // close attempts on `closeBlocked`, so nothing else to check here.
  const handleShellClose = useCallback(() => {
    if (step === 3 && (saveCompleted || startedJobCount > 0)) {
      handleClose();
    } else {
      props.onOpenChange(false);
    }
  }, [step, saveCompleted, startedJobCount, handleClose, props]);

  return {
    // identity / context
    sections,
    context: props.context,
    surface: props.surface,
    onOpenChange: props.onOpenChange,
    // step
    step, setStep,
    // configure
    selected, setSelected,
    hasMissingSetup, missingSetupMessage,
    openAccordionId, setOpenAccordionId,
    edits, updateEdit,
    storedPrompts,
    promptsLoading,
    sectionInputs, updateSectionInput,
    handleSavePromptEdits,
    // generate
    sectionState,
    jobStatus, startedJobCount,
    runAllGenerate,
    // review
    drafts, setDrafts,
    reviewOpenIds, setReviewOpenIds,
    reviewableCount,
    handleFooterAdd,
    // TODO(Phase 7): remove with utils/ai/* legacy stack
    // handlePasteClick,
    // pasteDrawers, setPasteDrawerOpen,
    // parserSpecFor,
    // assembledPromptFor,
    // handleApplyPastedRows,
    postAsDlogos, setPostAsDlogos,
    // save / lifecycle
    isSaving,
    saveCompleted,
    savedCount, failedCount,
    statusBySection,
    hasSubmittedSave,
    runAllApply,
    handleClose,
    handleShellClose,
    closeBlocked, closeBlockedMessage,
  };
}

export type SeedingFlow = ReturnType<typeof useSeedingFlow>;
