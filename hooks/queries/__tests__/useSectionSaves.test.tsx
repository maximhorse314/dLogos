// hooks/queries/__tests__/useSectionSaves.test.tsx
//
// TDD for useSectionSaves:
//   - dirty sections submit (one POST each)
//   - empty-queue sections are noop (no POST)
//   - statusBySection reflects per-section status from the poll response
//   - allDone flips when all sections are terminal (or noop)
//   - only ONE poll request per tick for many ids (batch GET)
//   - isSaving true while any section non-terminal, false when all done
//   - reset clears state

import React from "react";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSectionSaves } from "../useSectionSaves";
import type { SectionSaveInput } from "../useSectionSaves";
import type { OpsQueue } from "@/utils/admin/saveTargets/opsQueue";

// Mock submitSaveQueue from seedClient
jest.mock("@/components/admin/seeding/seedClient", () => ({
  // keep other exports available if imported elsewhere
  submitGenerate: jest.fn(),
  pollJob: jest.fn(),
  submitSaveQueue: jest.fn(),
  submitPageConfig: jest.fn(),
  submitPageConfigBundle: jest.fn(),
  fetchManageJobStatuses: (...args: unknown[]) =>
    jest.requireActual("@/components/admin/seeding/seedClient").fetchManageJobStatuses(...args),
}));

import { submitSaveQueue, submitPageConfigBundle } from "@/components/admin/seeding/seedClient";
// The seeding Server Actions over this test's fake backend (a fetch mock).
jest.mock("@/app/_shared/admin/seedingActions", () => require("@/components/admin/seeding/__tests__/helpers/seedingActionsOverFetch"));

const mockFetch = jest.fn();
global.fetch = mockFetch;

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function QueryWrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: qc }, children);
  };
}

const ctx = { podcast_id: "pod-1", x_handle: "@speaker" };
const TOKEN = "tok-abc";

function makeQueue(size: number): OpsQueue<{ id?: string; _tempId?: string; name: string }> {
  if (size === 0) return { inserts: [], updates: [], deletes: [] };
  return {
    inserts: Array.from({ length: size }, (_, i) => ({ _tempId: `t${i}`, name: `Row ${i}` })),
    updates: [],
    deletes: [],
  };
}

// Helper: build a batch-poll response body
function pollBody(
  statuses: Record<string, { status: string; result?: unknown; error?: string | null }>,
) {
  return JSON.stringify({ success: true, data: statuses });
}

beforeEach(() => {
  jest.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Test 1: dirty sections submit, noop sections don't
// ---------------------------------------------------------------------------
it("submits dirty sections and marks empty-queue sections as noop", async () => {
  (submitSaveQueue as jest.Mock).mockResolvedValue("job-bio");
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({ success: true, data: { "job-bio": { status: "succeeded", result: null } } }),
  });

  const inputs: SectionSaveInput[] = [
    { sectionId: "bio", queue: makeQueue(1), postAsDlogos: false, ctx },
    { sectionId: "links", queue: makeQueue(0), postAsDlogos: false, ctx }, // noop
  ];

  const { result } = renderHook(() => useSectionSaves(TOKEN), { wrapper: makeWrapper() });

  await act(async () => {
    await result.current.submit(inputs);
  });

  // Only bio section was dirty → one submitSaveQueue call
  expect(submitSaveQueue).toHaveBeenCalledTimes(1);
  expect(submitSaveQueue).toHaveBeenCalledWith("bio", makeQueue(1), ctx, TOKEN, false);

  // links was noop
  await waitFor(() => {
    expect(result.current.statusBySection["links"]).toEqual({ status: "noop" });
  });
});

// ---------------------------------------------------------------------------
// Test 2: statusBySection reflects per-section status from poll
// ---------------------------------------------------------------------------
it("maps poll results back to per-section status", async () => {
  (submitSaveQueue as jest.Mock).mockResolvedValueOnce("job-A").mockResolvedValueOnce("job-B");
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({
      success: true,
      data: {
        "job-A": { status: "running" },
        "job-B": { status: "queued" },
      },
    }),
  });

  const inputs: SectionSaveInput[] = [
    { sectionId: "sectionA", queue: makeQueue(1), postAsDlogos: false, ctx },
    { sectionId: "sectionB", queue: makeQueue(2), postAsDlogos: true, ctx },
  ];

  const { result } = renderHook(() => useSectionSaves(TOKEN), { wrapper: makeWrapper() });

  await act(async () => {
    await result.current.submit(inputs);
  });

  await waitFor(() => {
    expect(result.current.statusBySection["sectionA"]).toMatchObject({ status: "running" });
    expect(result.current.statusBySection["sectionB"]).toMatchObject({ status: "queued" });
  });

  expect(result.current.isSaving).toBe(true);
  expect(result.current.allDone).toBe(false);
});

// ---------------------------------------------------------------------------
// Test 3: allDone flips when all sections terminal (succeeded/failed)
// ---------------------------------------------------------------------------
it("allDone becomes true when all submitted sections reach terminal status", async () => {
  (submitSaveQueue as jest.Mock)
    .mockResolvedValueOnce("job-X")
    .mockResolvedValueOnce("job-Y");

  // First poll returns non-terminal, second returns terminal
  mockFetch
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          "job-X": { status: "running" },
          "job-Y": { status: "running" },
        },
      }),
    })
    .mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          "job-X": { status: "succeeded", result: { results: [] } },
          "job-Y": { status: "failed", error: "Something went wrong" },
        },
      }),
    });

  const inputs: SectionSaveInput[] = [
    { sectionId: "sec1", queue: makeQueue(1), postAsDlogos: false, ctx },
    { sectionId: "sec2", queue: makeQueue(1), postAsDlogos: false, ctx },
  ];

  const { result } = renderHook(() => useSectionSaves(TOKEN), { wrapper: makeWrapper() });

  await act(async () => {
    await result.current.submit(inputs);
  });

  // Wait for allDone to flip (polling drives this)
  await waitFor(
    () => {
      expect(result.current.allDone).toBe(true);
    },
    { timeout: 10_000 },
  );

  expect(result.current.isSaving).toBe(false);
  expect(result.current.statusBySection["sec1"]).toMatchObject({ status: "succeeded" });
  expect(result.current.statusBySection["sec2"]).toMatchObject({ status: "failed", error: "Something went wrong" });
});

// ---------------------------------------------------------------------------
// Test 4: only ONE poll request per tick for many ids (batch GET)
// ---------------------------------------------------------------------------
it("issues only ONE fetch per poll tick for multiple job ids", async () => {
  (submitSaveQueue as jest.Mock)
    .mockResolvedValueOnce("job-1")
    .mockResolvedValueOnce("job-2")
    .mockResolvedValueOnce("job-3");

  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({
      success: true,
      data: {
        "job-1": { status: "succeeded" },
        "job-2": { status: "succeeded" },
        "job-3": { status: "succeeded" },
      },
    }),
  });

  const inputs: SectionSaveInput[] = [
    { sectionId: "a", queue: makeQueue(1), postAsDlogos: false, ctx },
    { sectionId: "b", queue: makeQueue(1), postAsDlogos: false, ctx },
    { sectionId: "c", queue: makeQueue(1), postAsDlogos: false, ctx },
  ];

  const { result } = renderHook(() => useSectionSaves(TOKEN), { wrapper: makeWrapper() });

  await act(async () => {
    await result.current.submit(inputs);
  });

  await waitFor(() => expect(result.current.allDone).toBe(true), { timeout: 10_000 });

  // All fetches that went to the poll endpoint must have been batch calls
  // (one fetch per tick, not one fetch per job id per tick)
  const pollCalls = mockFetch.mock.calls.filter(([url]: [string]) =>
    typeof url === "string" && url.includes("jobIds="),
  );
  // Each poll call must contain ALL job ids in the URL (batch request)
  for (const [url] of pollCalls) {
    expect(url).toContain("job-1");
    expect(url).toContain("job-2");
    expect(url).toContain("job-3");
  }
  // Must have at least 1 poll call
  expect(pollCalls.length).toBeGreaterThan(0);
});

// ---------------------------------------------------------------------------
// Test 5: allDone is true immediately when all sections are noop
// ---------------------------------------------------------------------------
it("allDone true immediately when all inputs have empty queues", async () => {
  const inputs: SectionSaveInput[] = [
    { sectionId: "x", queue: makeQueue(0), postAsDlogos: false, ctx },
    { sectionId: "y", queue: makeQueue(0), postAsDlogos: false, ctx },
  ];

  const { result } = renderHook(() => useSectionSaves(TOKEN), { wrapper: makeWrapper() });

  await act(async () => {
    await result.current.submit(inputs);
  });

  expect(submitSaveQueue).not.toHaveBeenCalled();
  expect(result.current.statusBySection["x"]).toEqual({ status: "noop" });
  expect(result.current.statusBySection["y"]).toEqual({ status: "noop" });
  expect(result.current.allDone).toBe(true);
  expect(result.current.isSaving).toBe(false);
});

// ---------------------------------------------------------------------------
// Bundling: all page_config-writing sections collapse into ONE bundle job, and
// that single jobId is recorded against EVERY bundled section (each card polls it).
// ---------------------------------------------------------------------------
it("bundles page_config-writing sections into one job shared by every section", async () => {
  (submitPageConfigBundle as jest.Mock).mockResolvedValue("job-pc");
  // A non-page_config section in the same save still POSTs on its own.
  (submitSaveQueue as jest.Mock).mockResolvedValue("job-desc");
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({
      success: true,
      data: { "job-pc": { status: "succeeded" }, "job-desc": { status: "succeeded" } },
    }),
  });

  const inputs: SectionSaveInput[] = [
    { sectionId: "page_layout", queue: makeQueue(1), postAsDlogos: false, ctx },
    { sectionId: "similar_podcasts", queue: makeQueue(1), postAsDlogos: false, ctx },
    { sectionId: "description", queue: makeQueue(1), postAsDlogos: false, ctx },
  ];

  const { result } = renderHook(() => useSectionSaves(TOKEN), { wrapper: makeWrapper() });

  await act(async () => {
    await result.current.submit(inputs);
  });

  // ONE bundle POST covering the two page_config sections.
  expect(submitPageConfigBundle).toHaveBeenCalledTimes(1);
  const bundledIds = (submitPageConfigBundle as jest.Mock).mock.calls[0][0].map(
    (s: { sectionId: string }) => s.sectionId,
  );
  expect(bundledIds.sort()).toEqual(["page_layout", "similar_podcasts"]);
  // description is NOT in the bundle — it POSTs separately.
  expect(submitSaveQueue).toHaveBeenCalledTimes(1);
  expect(submitSaveQueue).toHaveBeenCalledWith("description", makeQueue(1), ctx, TOKEN, false);

  // The single bundle jobId is shared across both page_config sections.
  await waitFor(() => {
    expect(result.current.statusBySection["page_layout"]).toMatchObject({ status: "succeeded" });
    expect(result.current.statusBySection["similar_podcasts"]).toMatchObject({ status: "succeeded" });
    expect(result.current.statusBySection["description"]).toMatchObject({ status: "succeeded" });
  });
});

// ---------------------------------------------------------------------------
// Test 6: reset clears all state
// ---------------------------------------------------------------------------
// Test 7 (Finding 1): partial failure — A's jobId retained, B marked failed;
// retry does NOT re-POST section A (dedup-on-retry).
// ---------------------------------------------------------------------------
it("partial failure: A's jobId is retained; B is submit-failed; retry skips A", async () => {
  const mockSubmit = submitSaveQueue as jest.Mock;
  mockSubmit
    .mockResolvedValueOnce("job-A")            // section A succeeds on first call
    .mockRejectedValueOnce(new Error("net"))    // section B fails on first call
    .mockResolvedValueOnce("job-B-retry");      // section B succeeds on retry

  // Poll: A succeeded, B has no jobId initially
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({
      success: true,
      data: { "job-A": { status: "succeeded", result: null } },
    }),
  });

  const inputs: SectionSaveInput[] = [
    { sectionId: "sectionA", queue: makeQueue(1), postAsDlogos: false, ctx },
    { sectionId: "sectionB", queue: makeQueue(1), postAsDlogos: false, ctx },
  ];

  const { result } = renderHook(() => useSectionSaves(TOKEN), { wrapper: makeWrapper() });

  // First submit: A succeeds, B fails
  await act(async () => {
    await result.current.submit(inputs);
  });

  // A must be pollable (has a jobId); B must be submit-failed
  await waitFor(() => {
    expect(result.current.statusBySection["sectionB"]?.status).toBe("submit-failed");
  });

  // Section A must have an entry (queued or succeeded, depending on poll timing)
  const stA = result.current.statusBySection["sectionA"];
  expect(stA).toBeDefined();
  expect(stA?.status).not.toBe("submit-failed");

  // Second submit (retry): B should be re-posted; A must NOT be re-posted
  mockSubmit.mockClear();

  // Update poll to return B's job after retry
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({
      success: true,
      data: {
        "job-A": { status: "succeeded", result: null },
        "job-B-retry": { status: "succeeded", result: null },
      },
    }),
  });

  await act(async () => {
    await result.current.submit(inputs);
  });

  // submitSaveQueue must have been called only ONCE (for B), not twice (A skipped)
  expect(mockSubmit).toHaveBeenCalledTimes(1);
  expect(mockSubmit).toHaveBeenCalledWith(
    "sectionB",
    makeQueue(1),
    ctx,
    TOKEN,
    false,
  );
  expect(mockSubmit).not.toHaveBeenCalledWith("sectionA", expect.anything(), expect.anything(), expect.anything(), expect.anything());

  // After successful retry, allDone should eventually become true
  await waitFor(() => expect(result.current.allDone).toBe(true), { timeout: 10_000 });
});

// ---------------------------------------------------------------------------
// Test 6: reset clears statusBySection, isSaving, allDone
// ---------------------------------------------------------------------------
it("reset clears statusBySection, isSaving, allDone", async () => {
  (submitSaveQueue as jest.Mock).mockResolvedValue("job-r");
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({ success: true, data: { "job-r": { status: "succeeded" } } }),
  });

  const inputs: SectionSaveInput[] = [
    { sectionId: "bio", queue: makeQueue(1), postAsDlogos: false, ctx },
  ];

  const { result } = renderHook(() => useSectionSaves(TOKEN), { wrapper: makeWrapper() });

  await act(async () => {
    await result.current.submit(inputs);
  });

  await waitFor(() => expect(result.current.allDone).toBe(true));

  act(() => {
    result.current.reset();
  });

  expect(result.current.statusBySection).toEqual({});
  expect(result.current.allDone).toBe(false);
  expect(result.current.isSaving).toBe(false);
});
