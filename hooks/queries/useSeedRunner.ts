// hooks/queries/useSeedRunner.ts
import { useCallback } from "react";
import { useBatchJobs, type BatchOutcome, type JobStatus } from "@/hooks/queries/useBatchJobs";
import {
  submitGenerate, pollJob, type SeedClientContext,
} from "@/components/admin/seeding/seedClient";
import type { SectionRuntimeState, GenerateStatus, GenerateStats, ApplyStatus, Surface } from "@/components/admin/manage/types";

export type GenerateTask = { sectionId: string; ctx: SeedClientContext; accessToken: string; providerOverride?: string };

// Client wall-clock elapsed (submit → poll resolved) rides along on each result
// so the modal can show "time spent" per section. Wall-clock — not the worker's
// pure-LLM stat — is what the admin actually waited (queue + generation + poll).
// `stats` is the worker's own generation record (tokens/pure-LLM time), surfaced
// for the token-usage readout beside the wall-clock.
type GenResult = { rows: unknown[]; elapsedMs: number; stats?: GenerateStats };

// Map the worker's opaque stats blob (provider/model/tokens_in/tokens_out/
// elapsed_ms/attempts) to the UI's GenerateStats. Defensive — any missing/odd
// field just drops to undefined and the UI omits it.
function toGenerateStats(raw: unknown): GenerateStats | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const s = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const stats: GenerateStats = {
    tokens_in: num(s.tokens_in),
    tokens_out: num(s.tokens_out),
    elapsed_ms: num(s.elapsed_ms),
  };
  return stats.tokens_in == null && stats.tokens_out == null && stats.elapsed_ms == null
    ? undefined
    : stats;
}

function toGenerate(s: JobStatus): GenerateStatus {
  switch (s.kind) {
    case "idle": return { kind: "idle" };
    case "running": return { kind: "running" };
    case "done": {
      const r = s.result as GenResult;
      // Client wall-clock rides on the dedicated `elapsedMs`; undefined on the
      // manual markGenerated path (no timing), which the UI simply omits.
      return { kind: "ready", rows: r.rows, elapsedMs: r.elapsedMs, stats: r.stats };
    }
    case "error": return { kind: "error", message: s.message, detail: s.detail };
  }
}
// Kept for the `apply` slot in SectionRuntimeState — the save leg is now driven
// by useSectionSaves, but the slot must remain so the type is satisfied. It will
// always return idle here (no batch "save" jobs are submitted through useSeedRunner).
function toApply(s: JobStatus): ApplyStatus {
  switch (s.kind) {
    case "idle": return { kind: "idle" };
    case "running": return { kind: "running" };
    case "done": return { kind: "done", itemsCreated: 0 };
    case "error": return { kind: "error", message: s.message, detail: s.detail };
  }
}

/**
 * Seeding wrapper over useBatchJobs: builds generate/save tasks via seedClient
 * (submit→poll) and composes the existing { generate, apply } UI shape per section.
 * A future admin op writes its own thin wrapper over useBatchJobs the same way.
 */
export function useSeedRunner(opts: {
  surface: Surface;
  sectionIds: string[];
  resultToRows: (sectionId: string, result: unknown) => unknown[];
}) {
  const batch = useBatchJobs();
  const { resultToRows } = opts;

  // Composed, reducer-derived per-section status (recomputed each render — cheap).
  const jobs: Record<string, SectionRuntimeState> = {};
  for (const id of opts.sectionIds) {
    jobs[id] = { generate: toGenerate(batch.status("generate", id)), apply: toApply(batch.status("save", id)) };
  }

  // NOTE: depend on the STABLE primitive members (batch.runBatch / batch.setStatus /
  // batch.reset), NOT the whole `batch` object (a new literal each render). batch.reset
  // and batch.setStatus are useCallback([])-stable, so resetJobs/markGenerated are stable
  // — required because useSeedingFlow puts resetJobs in a mount useEffect (Task 5); a
  // dep on the whole `batch` would make resetJobs change every render → infinite loop /
  // mid-run status wipe.
  const { runBatch, setStatus, reset } = batch;

  const runGenerate = useCallback(
    (tasks: GenerateTask[]): Promise<BatchOutcome<GenResult>[]> =>
      runBatch<GenResult>("generate", tasks.map((t) => ({
        key: t.sectionId,
        run: async () => {
          const startedAt = Date.now();
          const jobId = await submitGenerate(t.sectionId, t.ctx, t.accessToken, t.providerOverride);
          const { result, stats } = await pollJob(jobId, t.accessToken);
          return { rows: resultToRows(t.sectionId, result), elapsedMs: Date.now() - startedAt, stats: toGenerateStats(stats) };
        },
      }))),
    [runBatch, resultToRows],
  );

  const markGenerated = useCallback(
    (sectionId: string, rows: unknown[]) =>
      setStatus("generate", sectionId, { kind: "done", result: { rows } }),
    [setStatus],
  );

  const resetJobs = useCallback(() => reset(), [reset]);

  return {
    jobs,
    runGenerate,
    isGenerating: batch.isRunning("generate"),
    isSaving: batch.isRunning("generate"), // legacy compat; generate is the only batch now
    markGenerated,
    resetJobs,
  };
}
