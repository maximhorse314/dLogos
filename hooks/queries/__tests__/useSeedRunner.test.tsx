// hooks/queries/__tests__/useSeedRunner.test.tsx
import React from "react";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSeedRunner } from "../useSeedRunner";
import { submitGenerate, pollJob } from "@/components/admin/seeding/seedClient";

jest.mock("@/components/admin/seeding/seedClient", () => ({
  submitGenerate: jest.fn(async () => "gen-1"),
  pollJob: jest.fn(),
}));

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return function QueryWrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: qc }, children);
  };
}
const ctx = { podcast_id: "p1", x_handle: "@n" };
const opts = {
  surface: "nomination" as const,
  sectionIds: ["catalysts"],
  resultToRows: (_id: string, r: unknown) => (r as { catalysts?: unknown[] }).catalysts ?? [],
};

beforeEach(() => {
  // pollJob now resolves { result, stats }; stats rides through to the UI.
  (pollJob as jest.Mock).mockImplementation(async () => ({
    result: { catalysts: [{ name: "Jo" }] },
    stats: { tokens_in: 10, tokens_out: 20 },
  }));
});

it("runGenerate composes a ready generate job with rows", async () => {
  const { result } = renderHook(() => useSeedRunner(opts), { wrapper: makeWrapper() });
  let out: any;
  await act(async () => { out = await result.current.runGenerate([{ sectionId: "catalysts", ctx, accessToken: "tok" }]); });
  expect(submitGenerate).toHaveBeenCalledWith("catalysts", ctx, "tok", undefined);
  expect(out[0]).toMatchObject({ key: "catalysts", ok: true });
  // Generate now carries client-measured wall-clock for the per-section timing UI.
  expect(result.current.jobs.catalysts.generate).toEqual({
    kind: "ready", rows: [{ name: "Jo" }], elapsedMs: expect.any(Number),
    stats: { tokens_in: 10, tokens_out: 20 },
  });
});

it("runSave is removed — save leg is now driven by useSectionSaves (batched queue path)", () => {
  // useSeedRunner no longer exposes runSave. Save is handled by useSectionSaves.
  const { result } = renderHook(() => useSeedRunner(opts), { wrapper: makeWrapper() });
  expect(result.current).not.toHaveProperty("runSave");
  // The apply slot in jobs still exists (SectionRuntimeState shape) but stays idle.
  expect(result.current.jobs.catalysts.apply).toEqual({ kind: "idle" });
});

it("markGenerated flips a section to ready", () => {
  const { result } = renderHook(() => useSeedRunner(opts), { wrapper: makeWrapper() });
  act(() => { result.current.markGenerated("catalysts", []); });
  expect(result.current.jobs.catalysts.generate).toEqual({ kind: "ready", rows: [] });
});
