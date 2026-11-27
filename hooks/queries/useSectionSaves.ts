// hooks/queries/useSectionSaves.ts
//
// Submit dirty section queues as batched ops-runner save jobs, then poll all
// job statuses with ONE batch poll (manageJobStatusesAction). Admin-only (the hub's
// Seed and Manage sections, the /admin modals); no client data library.
//
// Design pillars:
//  - ONE poll for N job ids; never N parallel polls.
//  - Polls every 2500ms while any job is non-terminal; stops once all are done.
//  - Empty-queue sections are marked "noop" immediately (no POST, no poll entry).
//  - `submit` uses Promise.allSettled so one section's POST failure never discards
//    the jobIds of succeeded sections.
//  - Sections with an existing jobId are skipped on retry (dedup-on-retry: once a
//    job is enqueued in ops-runner, re-submitting after it finishes creates a NEW
//    job → duplicate insert; skip prevents that).
//  - Failed POSTs mark the section `failed` immediately (surfaced in statusBySection;
//    counted as terminal so allDone can resolve and isSaving doesn't hang).
//  - `reset` clears all state (for reuse across modal opens).

import { useState, useCallback, useEffect, useRef } from "react";
import { submitSaveQueue, submitPageConfig, submitPageConfigBundle, fetchManageJobStatuses, SeedClientContext } from "@/components/admin/seeding/seedClient";
import { isPageConfigSection } from "@/constants/seedSectionRegistry";
import type { RowWithIdentity } from "@/utils/admin/saveTargets/opsQueue";
import { queueSize } from "@/utils/admin/saveTargets/opsQueue";

// A structural OpsQueue that accepts any row shape (covariant on the row type).
// Callers may pass OpsQueue<SomeConcreteRow> — all we need is the three arrays.
type AnyOpsQueue = {
  inserts: RowWithIdentity[];
  updates: RowWithIdentity[];
  deletes: string[];
};

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

// Statuses that come back from the poll endpoint (ops-runner job lifecycle).
type PolledJobStatus = "queued" | "running" | "succeeded" | "failed";

export type JobState =
  | { status: PolledJobStatus; result?: unknown; error?: string | null }
  | { status: "noop" }
  // "submit-failed" = the POST itself rejected (before any job was created).
  // Counted as terminal so allDone/isSaving resolve; the section has no jobId to poll.
  | { status: "submit-failed"; error: string };

export type SectionSaveInput =
  | { sectionId: string; queue: AnyOpsQueue; postAsDlogos: boolean; ctx: SeedClientContext }
  | {
      sectionId: "page_config";
      // Either may be present: a layout-only save omits customTitle; a title-only
      // save omits pageConfig. `hasCustomTitle` marks intent to write custom_title
      // (so it can be cleared to null).
      pageConfig?: unknown;
      customTitle?: string | null;
      hasCustomTitle?: boolean;
      ctx: SeedClientContext;
    };

// "submit-failed" is terminal: the POST itself failed; there's no jobId to poll.
const TERMINAL = new Set(["succeeded", "failed", "submit-failed"]);
const POLL_INTERVAL_MS = 2500;
// After this many CONSECUTIVE failed poll ticks we stop the spinner and surface
// a poll error instead of polling forever. The save job itself may well have
// succeeded server-side (the GET status endpoint just couldn't be reached) — so
// the message tells the admin to refresh to verify rather than asserting failure.
// Was the silent-infinite-"Saving…" bug: a 500 on the poll used to be swallowed
// into `{}`, leaving every section stuck non-terminal forever.
const MAX_POLL_FAILURES = 4;

// ---------------------------------------------------------------------------
// Batch poll fetcher
// ---------------------------------------------------------------------------

// THROWS (never swallows into `{}`) so the caller's failure counter advances and
// the poll can give up instead of spinning forever on a persistent failure.
const fetchJobStatuses = fetchManageJobStatuses;

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useSectionSaves(accessToken: string): {
  submit: (inputs: SectionSaveInput[]) => Promise<void>;
  statusBySection: Record<string, JobState>;
  isSaving: boolean;
  allDone: boolean;
  /** True only when every submitted section reached a non-error terminal state
   *  (succeeded or noop). The Save UI shows "Saved" off THIS, not `allDone` —
   *  `allDone` also counts failures, so keying "Saved" off it lied on failure. */
  succeeded: boolean;
  /** Count of sections that failed (job failed OR the POST itself failed). */
  failedCount: number;
  /** Non-null when polling gave up after repeated errors; the save may still
   *  have landed server-side, so the message asks the admin to refresh. */
  pollError: string | null;
  reset: () => void;
} {
  // sectionId → jobId (only for sections that were submitted, not noop)
  const [jobIdsBySection, setJobIdsBySection] = useState<Record<string, string>>({});
  // sectionId → noop mark (sections with empty queues); stored as array to avoid
  // ES5 Set-iteration issues (tsconfig target: "es5" prohibits for-of on Set).
  const [noopSections, setNoopSections] = useState<string[]>([]);
  // sectionId → error string for sections whose POST itself rejected (no jobId).
  // These are counted as terminal so allDone/isSaving can resolve without polling.
  const [submitFailedSections, setSubmitFailedSections] = useState<Record<string, string>>({});

  // Consecutive poll-failure tracking. The ref is the live counter (mutated in
  // the poll without forcing a render); `pollError` is the surfaced message
  // once the counter crosses MAX_POLL_FAILURES.
  const pollFailuresRef = useRef(0);
  const [pollError, setPollError] = useState<string | null>(null);
  // The last answer per job id (merged across ticks).
  const [pollResult, setPollResult] = useState<Record<string, { status: string; result?: unknown; error?: string | null }>>({});

  const activeJobIds = Object.values(jobIdsBySection);
  // Sorted, so any permutation of the same ids is one poll.
  const idsKey = [...activeJobIds].sort().join(",");

  // Are all submitted (non-noop) sections terminal? Then the poll stops.
  const allJobsTerminal =
    activeJobIds.length > 0 &&
    activeJobIds.every((id) => {
      const s = pollResult[id];
      return s ? TERMINAL.has(s.status) : false;
    });

  // ---------------------------------------------------------------------------
  // ONE batch poll: at once, then every POLL_INTERVAL_MS until all jobs are
  // terminal or the poll gives up.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!idsKey || allJobsTerminal || pollError) return;
    let cancelled = false;
    const ids = idsKey.split(",");
    const tick = async () => {
      try {
        const data = await fetchJobStatuses(ids, accessToken);
        if (cancelled) return;
        // A good tick clears the failure streak (and any surfaced error).
        pollFailuresRef.current = 0;
        setPollResult((prev) => ({ ...prev, ...data }));
      } catch {
        if (cancelled) return;
        pollFailuresRef.current += 1;
        if (pollFailuresRef.current >= MAX_POLL_FAILURES) {
          setPollError(
            "Couldn't confirm the save — the status check kept failing. Your changes may have saved; refresh to verify.",
          );
        }
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [idsKey, allJobsTerminal, pollError, accessToken]);

  // ---------------------------------------------------------------------------
  // Derived per-section status
  // ---------------------------------------------------------------------------
  const statusBySection: Record<string, JobState> = {};

  // Noop sections
  noopSections.forEach((id) => {
    statusBySection[id] = { status: "noop" };
  });

  // Submit-failed sections (POST rejected before any job was created)
  for (const [sectionId, errMsg] of Object.entries(submitFailedSections)) {
    statusBySection[sectionId] = { status: "submit-failed", error: errMsg };
  }

  // Submitted sections — map jobId status back to sectionId
  for (const [sectionId, jobId] of Object.entries(jobIdsBySection)) {
    const jobStatus = pollResult?.[jobId];
    if (jobStatus) {
      statusBySection[sectionId] = {
        status: jobStatus.status as PolledJobStatus,
        result: jobStatus.result,
        error: jobStatus.error,
      };
    } else {
      // submitted but no poll result yet → treat as queued
      statusBySection[sectionId] = { status: "queued" };
    }
  }

  // ---------------------------------------------------------------------------
  // Aggregate flags
  // ---------------------------------------------------------------------------
  const allSubmittedSectionIds = Object.keys(jobIdsBySection)
    .concat(noopSections)
    .concat(Object.keys(submitFailedSections));

  const hasAnySubmitted = allSubmittedSectionIds.length > 0;

  const isSaving =
    // A poll that gave up ends the in-flight state — we no longer know the
    // status, so we stop the spinner and surface `pollError` instead.
    !pollError &&
    hasAnySubmitted &&
    allSubmittedSectionIds.some((sectionId) => {
      const state = statusBySection[sectionId];
      if (!state) return true; // not yet polled → considered in-flight
      if (state.status === "noop") return false;
      return !TERMINAL.has(state.status);
    });

  const allDone =
    hasAnySubmitted &&
    allSubmittedSectionIds.every((sectionId) => {
      const state = statusBySection[sectionId];
      if (!state) return false;
      if (state.status === "noop") return true;
      // submit-failed and polled-failed/succeeded are all terminal
      return TERMINAL.has(state.status);
    });

  // Count of sections that ended in a failure (job failed or POST failed).
  const failedCount = allSubmittedSectionIds.filter((sectionId) => {
    const st = statusBySection[sectionId]?.status;
    return st === "failed" || st === "submit-failed";
  }).length;

  // "Saved" is true ONLY when everything finished cleanly — no failures and no
  // poll error. Keyed off this, the UI never claims success on a failed save.
  const succeeded = allDone && !pollError && failedCount === 0;

  // ---------------------------------------------------------------------------
  // submit
  // ---------------------------------------------------------------------------
  const submit = useCallback(
    async (inputs: SectionSaveInput[]) => {
      // Read current jobIdsBySection via a functional-update pattern below.
      // We need the snapshot at call time to implement dedup-on-retry.
      // Capture it here so we can reference it inside the allSettled callback.
      // NOTE: because this is a callback that closes over state, we read it
      // from a local variable updated by setJobIdsBySection functional form below,
      // but since we need it BEFORE setting, we declare it from a ref-like read:
      // We'll use a two-pass approach — read via a set-functional update trick.
      // Simpler: keep a local snapshot from the most recent render.
      // The hook re-renders on every state change so `jobIdsBySection` is always
      // the latest value at call time (same as the ref-read pattern).
      // Recovery after the poll gave up (`pollError`): we never confirmed whether
      // the prior jobs landed, so a re-save must start CLEAN — otherwise
      // dedup-on-retry skips every section that still holds a stale jobId and the
      // save silently does nothing. Clear all prior job state + the error so this
      // attempt resubmits and the spinner returns. (Idempotent sections upsert
      // safely; the message already told the admin to refresh to verify.)
      if (pollError) {
        setJobIdsBySection({});
        setNoopSections([]);
        setSubmitFailedSections({});
        setPollResult({});
        setPollError(null);
        pollFailuresRef.current = 0;
      }
      const currentJobIds = pollError ? {} : jobIdsBySection;
      const currentSubmitFailed = pollError ? {} : submitFailedSections;

      // -----------------------------------------------------------------------
      // Clear ONLY sections that are NOT already in flight (i.e. have no jobId
      // and are not currently submit-failed from a prior attempt).
      // On RETRY: sections that already have a jobId must be skipped entirely —
      // re-submitting them creates a new job in ops-runner (duplicate insert).
      // -----------------------------------------------------------------------
      const sectionsToRetry = inputs.filter(({ sectionId }) =>
        // Skip if already submitted successfully (has a jobId from a prior run)
        !currentJobIds[sectionId] &&
        // Also skip if it's a noop already in noopSections; we'll keep those
        // but that's handled below by queueSize check.
        true,
      );

      // Reset only the submit-failed entries for the sections we're about to retry
      // so their pill clears and re-enters the in-flight state.
      const retriedFailedIds = sectionsToRetry
        .filter(({ sectionId }) => currentSubmitFailed[sectionId])
        .map(({ sectionId }) => sectionId);
      if (retriedFailedIds.length > 0) {
        setSubmitFailedSections((prev) => {
          const next = { ...prev };
          for (const id of retriedFailedIds) delete next[id];
          return next;
        });
      }

      // On a FRESH submit (no prior jobIds at all), clear everything.
      const isFresh = Object.keys(currentJobIds).length === 0;
      if (isFresh) {
        setNoopSections([]);
        setSubmitFailedSections({});
      }

      // -----------------------------------------------------------------------
      // Build submission TASKS. Each task maps to ONE ops-runner job and covers
      // one or more sectionIds. Every page_config-writing section is collapsed
      // into a SINGLE bundle task (one job) — its ops run sequentially in the
      // worker, so the read-modify-write merges into the one page_config column
      // never race (and we need no atomic-merge RPC). Everything else is one task
      // per section, exactly as before.
      // -----------------------------------------------------------------------
      type Task = { sectionIds: string[]; run: () => Promise<string | null> };
      const tasks: Task[] = [];

      // page_config bundle: queue inputs whose section writes page_config. The
      // synthetic nomination "page_config" input (a different table/path) is NOT
      // in the registry, so isPageConfigSection() returns false for it.
      const bundleInputs = sectionsToRetry.filter(
        (i): i is Extract<SectionSaveInput, { queue: AnyOpsQueue }> =>
          "queue" in i && isPageConfigSection(i.sectionId),
      );
      const singleInputs = sectionsToRetry.filter(
        (i) => !("queue" in i && isPageConfigSection(i.sectionId)),
      );

      for (const input of singleInputs) {
        tasks.push({
          sectionIds: [input.sectionId],
          run: async () => {
            const { sectionId, ctx } = input;
            // --- page_config branch (also carries the custom_title page heading) ---
            if (sectionId === "page_config") {
              const pc = input as Extract<SectionSaveInput, { sectionId: "page_config" }>;
              return submitPageConfig(
                pc.pageConfig,
                ctx,
                accessToken,
                pc.hasCustomTitle ? { customTitle: pc.customTitle ?? null } : undefined,
              );
            }
            // --- queue branch ---
            const { queue, postAsDlogos } = input as Extract<SectionSaveInput, { queue: AnyOpsQueue }>;
            if (queueSize(queue) === 0) return null;
            return submitSaveQueue(
              sectionId,
              queue as { inserts: unknown[]; updates: unknown[]; deletes: string[] },
              ctx,
              accessToken,
              postAsDlogos,
            );
          },
        });
      }

      if (bundleInputs.length > 0) {
        const nonEmpty = bundleInputs.filter((i) => queueSize(i.queue) > 0);
        const ctx = bundleInputs[0].ctx;
        // Sections with an empty queue contribute nothing → noop'd directly.
        const emptyBundleIds = bundleInputs.filter((i) => queueSize(i.queue) === 0).map((i) => i.sectionId);
        if (nonEmpty.length > 0) {
          tasks.push({
            sectionIds: nonEmpty.map((i) => i.sectionId),
            run: () =>
              submitPageConfigBundle(
                nonEmpty.map((i) => ({
                  sectionId: i.sectionId,
                  queue: i.queue as { inserts: unknown[]; updates: unknown[]; deletes: string[] },
                  postAsDlogos: i.postAsDlogos,
                })),
                ctx,
                accessToken,
              ),
          });
        }
        if (emptyBundleIds.length > 0) {
          // A resolved-noop task (no POST) so these sections still reach a terminal state.
          tasks.push({ sectionIds: emptyBundleIds, run: async () => null });
        }
      }

      // -----------------------------------------------------------------------
      // Fire all task POSTs (allSettled = no partial loss).
      // -----------------------------------------------------------------------
      const results = await Promise.allSettled(tasks.map((t) => t.run()));

      // -----------------------------------------------------------------------
      // Commit results atomically — ALWAYS update state regardless of failures.
      // A task's outcome applies to EVERY sectionId it covers (a bundle job's
      // single jobId is recorded against each bundled section, so each card polls
      // it and shows the shared outcome).
      // -----------------------------------------------------------------------
      const newJobIds: Record<string, string> = {};
      const newNoops: string[] = [];
      const newFailed: Record<string, string> = {};

      results.forEach((settled, i) => {
        const { sectionIds } = tasks[i];
        if (settled.status === "fulfilled") {
          const jobId = settled.value;
          if (jobId) {
            for (const sid of sectionIds) newJobIds[sid] = jobId;
          } else {
            for (const sid of sectionIds) newNoops.push(sid);
          }
        } else {
          const err = settled.reason;
          // Prefer the technical `detail` (SeedError) over the generic user-facing
          // message — admins need the real reason ("invalid column X", HTTP 502,
          // etc.), not "Something went wrong". Fall back to message, then String().
          const detail =
            err && typeof err === "object" && "detail" in err
              ? String((err as { detail?: unknown }).detail ?? "")
              : "";
          const msg = detail || (err instanceof Error ? err.message : String(err ?? "Unknown error"));
          for (const sid of sectionIds) newFailed[sid] = msg;
        }
      });

      // Merge new jobIds with any existing ones (preserve prior successful submits)
      if (Object.keys(newJobIds).length > 0) {
        setJobIdsBySection((prev) => ({ ...prev, ...newJobIds }));
      }
      if (newNoops.length > 0) {
        setNoopSections((prev) => {
          const existing = new Set(prev);
          const toAdd = newNoops.filter((id) => !existing.has(id));
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
      }
      if (Object.keys(newFailed).length > 0) {
        setSubmitFailedSections((prev) => ({ ...prev, ...newFailed }));
      }
    },
    // jobIdsBySection and submitFailedSections are included so dedup-on-retry
    // reads the current state on each call. accessToken is the auth credential.
     
    [accessToken, jobIdsBySection, submitFailedSections, pollError],
  );

  // ---------------------------------------------------------------------------
  // reset
  // ---------------------------------------------------------------------------
  const reset = useCallback(() => {
    setJobIdsBySection({});
    setNoopSections([]);
    setSubmitFailedSections({});
    setPollResult({});
  }, []);

  return { submit, statusBySection, isSaving, allDone, succeeded, failedCount, pollError, reset };
}
