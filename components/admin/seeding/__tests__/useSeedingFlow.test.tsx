import { renderHook, act, waitFor } from "@testing-library/react";
import { useSeedingFlow } from "../useSeedingFlow";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
// The seeding Server Actions over this test's fake backend (a fetch mock).
jest.mock("@/app/_shared/admin/seedingActions", () => require("@/components/admin/seeding/__tests__/helpers/seedingActionsOverFetch"));

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: qc }, children);
  }
  return Wrapper;
}

jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: "tok", isLoading: false, error: null }),
}));
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
jest.mock("@/hooks/queries/useAdminPrompts", () => ({
  useAdminPromptsQuery: () => ({ byKey: {}, isLoading: false, error: null }),
  useSavePromptMutation: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

const ok = (data: unknown) => ({ ok: true, json: async () => ({ success: true, error: null, data }) });

const props = {
  surface: "nomination" as const,
  context: { podcast_id: "p1", podcast_name: "Show", x_handle: "@n", nominee_name: "Jane" },
  initialSelected: ["catalysts"],
  onOpenChange: jest.fn(),
};

beforeEach(() => mockFetch.mockReset());

it("does not fetch legacy prompts on mount", async () => {
  renderHook(() => useSeedingFlow(props), { wrapper: makeWrapper() });
  // Allow effects to flush.
  await act(async () => {});
  const urls = mockFetch.mock.calls.map((c) => String(c[0]));
  expect(urls.some((u) => u.includes("/api/v2/admin/ai/prompts"))).toBe(false);
});

it("generates a section through the seed API and stores drafts", async () => {
  mockFetch
    .mockResolvedValueOnce(ok({ jobId: "g1", deduped: false }))                  // submitGenerate
    .mockResolvedValueOnce(ok({ status: "succeeded", result: {                    // pollJob
      catalysts: [{ name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "" }],
    } }));
  const { result } = renderHook(() => useSeedingFlow(props), { wrapper: makeWrapper() });
  await act(async () => { await result.current.runAllGenerate(); });
  await waitFor(() => expect(result.current.sectionState.catalysts.generate.kind).toBe("ready"));
  expect(result.current.drafts.catalysts).toHaveLength(1);
  const genBody = JSON.parse(mockFetch.mock.calls[0][1].body as string);
  expect(genBody).toMatchObject({ action: "generate", section_id: "catalysts" });
});

it("saves through the seed API and reloads on success", async () => {
  // JSDOM 26 locks window.location as non-configurable so we can't replace reload
  // directly. Instead we verify: (a) the save body uses the new queue shape, (b)
  // saveCompleted transitions to true (the condition that triggers reload in
  // handleClose), and (c) handleClose does NOT call onOpenChange(false) — meaning
  // it took the reload branch.
  const onOpenChange = jest.fn();
  mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    // Generate POST → /admin/seed
    if (url === "/api/v2/admin/seed") {
      const body = JSON.parse((init?.body as string) ?? "{}");
      if (body.action === "generate") return ok({ jobId: "g1", deduped: false });
    }
    // Save POST → /admin/manage
    if (url === "/api/v2/admin/manage") {
      const body = JSON.parse((init?.body as string) ?? "{}");
      if (body.action === "save") return ok({ jobId: "s1", deduped: false });
    }
    if (typeof url === "string" && url.startsWith("/api/v2/admin/seed?jobId=gen-")) {
      return ok({ status: "succeeded", result: {
        catalysts: [{ name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "" }],
      } });
    }
    if (typeof url === "string" && url.startsWith("/api/v2/admin/seed?jobId=g1")) {
      return ok({ status: "succeeded", result: {
        catalysts: [{ name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "" }],
      } });
    }
    // Batch poll for save job — /admin/manage?jobIds=s1
    if (typeof url === "string" && url.includes("jobIds=s1")) {
      return ok({ s1: { status: "succeeded", result: { results: [{ items_affected: 1 }] } } });
    }
    return ok({});
  });
  const { result } = renderHook(() => useSeedingFlow({ ...props, onOpenChange }), { wrapper: makeWrapper() });
  await act(async () => { await result.current.runAllGenerate(); });
  await waitFor(() => expect(result.current.sectionState.catalysts.generate.kind).toBe("ready"));
  await act(async () => { await result.current.runAllApply(); });
  // Verify save body shape: uses queue (not data)
  const saveCall = mockFetch.mock.calls.find(
    (c) => c[0] === "/api/v2/admin/manage" && JSON.parse((c[1].body as string)).action === "save",
  );
  expect(saveCall).toBeDefined();
  const saveBody = JSON.parse(saveCall![1].body as string);
  expect(saveBody).toMatchObject({ action: "save", section_id: "catalysts", postAsDlogos: true });
  // New shape: queue replaces data
  expect(saveBody.queue).toBeDefined();
  expect(saveBody.queue.inserts).toBeDefined();
  // Generated catalysts row should appear as an insert (has _tempId stripped)
  expect(saveBody.queue.inserts).toHaveLength(1);
  expect(saveBody.data).toBeUndefined();
  // saveCompleted + anySaved = true means handleClose takes the reload branch
  await waitFor(() => expect(result.current.saveCompleted).toBe(true));
  expect(result.current.savedCount).toBeGreaterThan(0);
  // handleClose should NOT call onOpenChange(false) — it takes the reload path.
  // jsdom cannot reload (nor can a test spy on location.reload); it reports the
  // attempt as "Not implemented: navigation", which pins that reload was called.
  const navError = jest.spyOn(console, "error").mockImplementation(() => {});
  await act(async () => { result.current.handleClose(); });
  expect(onOpenChange).not.toHaveBeenCalled();
  expect(navError).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining("Not implemented: navigation") }));
  navError.mockRestore();
});

it("blocks close while generating, unblocks after save completes", async () => {
  mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    // Generate POST → /admin/seed
    if (url === "/api/v2/admin/seed") {
      const body = JSON.parse((init?.body as string) ?? "{}");
      if (body.action === "generate") return ok({ jobId: "g1", deduped: false });
    }
    // Save POST → /admin/manage
    if (url === "/api/v2/admin/manage") {
      const body = JSON.parse((init?.body as string) ?? "{}");
      if (body.action === "save") return ok({ jobId: "s1", deduped: false });
    }
    if (typeof url === "string" && url.startsWith("/api/v2/admin/seed?jobId=g1")) {
      return ok({ status: "succeeded", result: {
        catalysts: [{ name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "" }],
      } });
    }
    // Save poll → /admin/manage?jobIds=s1
    if (typeof url === "string" && url.includes("jobIds=s1")) {
      return ok({ s1: { status: "succeeded", result: { results: [{ items_affected: 1 }] } } });
    }
    return ok({});
  });
  const { result } = renderHook(() => useSeedingFlow(props), { wrapper: makeWrapper() });
  expect(result.current.closeBlocked).toBe(false);
  await act(async () => { await result.current.runAllGenerate(); });
  // generate initiated → close stays blocked until save completes
  expect(result.current.closeBlocked).toBe(true);
  await act(async () => { await result.current.runAllApply(); });
  // Save submitted; poll will flip saveCompleted once job resolves.
  await waitFor(() => expect(result.current.saveCompleted).toBe(true));
  expect(result.current.closeBlocked).toBe(false);
});
