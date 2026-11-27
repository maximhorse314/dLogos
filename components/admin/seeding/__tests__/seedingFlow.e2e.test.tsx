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

// Generation output per section (the wrapper shape the worker returns).
const GEN_RESULT: Record<string, unknown> = {
  why_this_matters: { why_this_matters: "Because this matters.", sources: [] },
  topics_questions: { items: [{ type: "question", title: "Why now?", description: "" }] },
  embedded_media: { items: [{ url: "https://x.com/a/1", description: "viral take" }] },
  updates: { updates: [{ title: "", content: "🚀 Nomination created" }] },
  catalysts: { catalysts: [{ name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "" }] },
};

// Route the mocked fetch by URL + body.action/section_id.
function install(section: string) {
  mockFetch.mockReset();
  mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    // Generate POSTs → /admin/seed
    if (url === "/api/v2/admin/seed") {
      const body = JSON.parse((init?.body as string) ?? "{}");
      if (body.action === "generate") return ok({ jobId: `gen-${body.section_id}`, deduped: false });
    }
    // Save POSTs → /admin/manage
    if (url === "/api/v2/admin/manage") {
      const body = JSON.parse((init?.body as string) ?? "{}");
      if (body.action === "save") return ok({ jobId: `save-${body.section_id}`, deduped: false });
    }
    // Generate single-job poll (useBatchJobs / pollJob uses ?jobId=) — on /admin/seed
    if (typeof url === "string" && url.startsWith("/api/v2/admin/seed?jobId=gen-")) {
      return ok({ status: "succeeded", result: GEN_RESULT[section] });
    }
    // Save batch poll (useSectionSaves uses ?jobIds=) — now on /admin/manage
    if (typeof url === "string" && url.includes("/api/v2/admin/manage") && url.includes("jobIds=save-")) {
      const jobId = `save-${section}`;
      return ok({ [jobId]: { status: "succeeded", result: { results: [{ items_affected: 1 }] } } });
    }
    return ok({ status: "succeeded", result: {} });
  });
}

const baseProps = {
  surface: "nomination" as const,
  context: { podcast_id: "p1", podcast_name: "Show", podcast_description: "d", x_handle: "@n", nominee_name: "Jane" },
  onOpenChange: jest.fn(),
};

describe.each(["why_this_matters", "topics_questions", "embedded_media", "updates", "catalysts"])(
  "seeding flow E2E: %s",
  (section) => {
    it("generates then saves through the seed API", async () => {
      install(section);
      const { result } = renderHook(() => useSeedingFlow({ ...baseProps, initialSelected: [section] }), { wrapper: makeWrapper() });

      await act(async () => { await result.current.runAllGenerate(); });
      await waitFor(() => expect(result.current.sectionState[section].generate.kind).toBe("ready"));
      expect((result.current.drafts[section] ?? []).length).toBeGreaterThan(0);

      await act(async () => { await result.current.runAllApply(); });
      // New save path: poll via useSectionSaves; saveCompleted flips once job terminal
      await waitFor(() => expect(result.current.saveCompleted).toBe(true));

      // Verify the save POST uses the new queue shape (not data) and hits /admin/manage
      const saveCall = mockFetch.mock.calls.find(
        (c) => c[0] === "/api/v2/admin/manage" && JSON.parse((c[1].body as string)).action === "save",
      );
      expect(saveCall).toBeDefined();
      const saveBody = JSON.parse(saveCall![1].body as string);
      expect(saveBody.section_id).toBe(section);
      // New wire: queue replaces data
      expect(saveBody.queue).toBeDefined();
      expect(saveBody.queue).toMatchObject({ inserts: expect.any(Array), updates: expect.any(Array), deletes: expect.any(Array) });
      // Generated rows should appear as inserts (no data blob)
      expect(saveBody.data).toBeUndefined();
    });
  },
);
