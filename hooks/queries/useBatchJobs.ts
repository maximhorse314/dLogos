// hooks/queries/useBatchJobs.ts
// Admin-only (the hub's Seed section, the /admin seeding modal): per-item status for a batch of
// async tasks, in a local reducer. No client data library.
import { useCallback, useReducer } from "react";

export type JobStatus<T = unknown> =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "done"; result: T }
  | { kind: "error"; message: string; detail?: string };

export type BatchTask<T> = { key: string; run: () => Promise<T> };
export type BatchOutcome<T = unknown> =
  | { key: string; ok: true; result: T }
  | { key: string; ok: false; error: string; detail?: string };

const IDLE: JobStatus = { kind: "idle" };
const slot = (op: string, key: string) => `${op}:${key}`;

type State = Record<string, JobStatus>;
type Action =
  | { type: "set"; op: string; key: string; status: JobStatus }
  | { type: "reset"; op?: string };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "set":
      return { ...state, [slot(action.op, action.key)]: action.status };
    case "reset": {
      if (!action.op) return {};
      const next: State = {};
      for (const k of Object.keys(state)) if (!k.startsWith(`${action.op}:`)) next[k] = state[k];
      return next;
    }
    default:
      return state;
  }
}

function messageDetail(e: unknown): { message: string; detail?: string } {
  if (e instanceof Error) {
    const detail = (e as { detail?: unknown }).detail;
    return { message: e.message, detail: typeof detail === "string" ? detail : undefined };
  }
  return { message: "Something went wrong. Please try again." };
}

/**
 * Generic batch-jobs primitive: runs N labelled async tasks concurrently, tracks
 * per-(op,item) status in a local reducer (transient UI state), and awaits all.
 * Transport-agnostic: a task's `run` may submit→poll, or call a Server Action.
 * The reusable substrate for any admin op (seeding wraps it).
 */
export function useBatchJobs() {
  const [state, dispatch] = useReducer(reducer, {});

  const runBatch = useCallback(
    <T,>(opType: string, tasks: BatchTask<T>[]): Promise<BatchOutcome<T>[]> =>
      // Each task catches its own error, so Promise.all never rejects → allSettled semantics.
      Promise.all(
        tasks.map(async (t): Promise<BatchOutcome<T>> => {
          dispatch({ type: "set", op: opType, key: t.key, status: { kind: "running" } });
          try {
            const result = await t.run();
            dispatch({ type: "set", op: opType, key: t.key, status: { kind: "done", result } });
            return { key: t.key, ok: true, result };
          } catch (e) {
            const { message, detail } = messageDetail(e);
            dispatch({ type: "set", op: opType, key: t.key, status: { kind: "error", message, detail } });
            return { key: t.key, ok: false, error: message, detail };
          }
        }),
      ),
    [],
  );

  const status = useCallback(
    (opType: string, itemKey: string): JobStatus => state[slot(opType, itemKey)] ?? IDLE,
    [state],
  );

  const isRunning = useCallback(
    (opType: string): boolean =>
      Object.entries(state).some(([k, v]) => k.startsWith(`${opType}:`) && v.kind === "running"),
    [state],
  );

  const setStatus = useCallback(
    (opType: string, itemKey: string, s: JobStatus) => dispatch({ type: "set", op: opType, key: itemKey, status: s }),
    [],
  );

  const reset = useCallback((opType?: string) => dispatch({ type: "reset", op: opType }), []);

  return { runBatch, status, isRunning, setStatus, reset };
}
