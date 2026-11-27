// hooks/queries/__tests__/useBatchJobs.test.tsx
import { renderHook, act, waitFor } from "@testing-library/react";
import { useBatchJobs } from "../useBatchJobs";

it("runs tasks and moves each to done", async () => {
  const { result } = renderHook(() => useBatchJobs());
  let outcomes: unknown;
  await act(async () => {
    outcomes = await result.current.runBatch("op", [
      { key: "a", run: async () => 1 },
      { key: "b", run: async () => 2 },
    ]);
  });
  expect(outcomes).toEqual([
    { key: "a", ok: true, result: 1 },
    { key: "b", ok: true, result: 2 },
  ]);
  expect(result.current.status("op", "a")).toEqual({ kind: "done", result: 1 });
});

it("captures a failure (message + detail) without aborting siblings", async () => {
  const { result } = renderHook(() => useBatchJobs());
  let outcomes: any;
  await act(async () => {
    outcomes = await result.current.runBatch("op", [
      { key: "a", run: async () => { const e: any = new Error("nope"); e.detail = "DEV"; throw e; } },
      { key: "b", run: async () => 2 },
    ]);
  });
  expect(outcomes[0]).toEqual({ key: "a", ok: false, error: "nope", detail: "DEV" });
  expect(outcomes[1]).toEqual({ key: "b", ok: true, result: 2 });
  expect(result.current.status("op", "a")).toMatchObject({ kind: "error", message: "nope", detail: "DEV" });
});

it("isRunning true during flight, false after; reset clears", async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  const { result } = renderHook(() => useBatchJobs());
  let p: Promise<unknown> = Promise.resolve();
  act(() => { p = result.current.runBatch("op", [{ key: "a", run: async () => { await gate; return 1; } }]); });
  await waitFor(() => expect(result.current.isRunning("op")).toBe(true));
  await act(async () => { release(); await p; });
  expect(result.current.isRunning("op")).toBe(false);
  act(() => { result.current.reset("op"); });
  expect(result.current.status("op", "a")).toEqual({ kind: "idle" });
});

// Incremental updates: a fast section must flip to "done" the moment it resolves,
// WITHOUT waiting for a slow sibling — the modal shows per-section progress as it
// happens rather than blocking on the slowest job.
it("surfaces each section independently (fast done while slow still running)", async () => {
  let releaseSlow: () => void = () => {};
  const slowGate = new Promise<void>((r) => { releaseSlow = r; });
  const { result } = renderHook(() => useBatchJobs());

  let p: Promise<unknown> = Promise.resolve();
  act(() => {
    p = result.current.runBatch("op", [
      { key: "fast", run: async () => "quick" },
      { key: "slow", run: async () => { await slowGate; return "eventually"; } },
    ]);
  });

  // Before the slow task is released: fast is already done, slow still running.
  await waitFor(() => expect(result.current.status("op", "fast")).toEqual({ kind: "done", result: "quick" }));
  expect(result.current.status("op", "slow")).toEqual({ kind: "running" });

  await act(async () => { releaseSlow(); await p; });
  expect(result.current.status("op", "slow")).toEqual({ kind: "done", result: "eventually" });
});

it("setStatus writes a status directly", () => {
  const { result } = renderHook(() => useBatchJobs());
  act(() => { result.current.setStatus("op", "a", { kind: "done", result: { rows: [] } }); });
  expect(result.current.status("op", "a")).toEqual({ kind: "done", result: { rows: [] } });
});
