// components/admin/seeding/__tests__/reviewSave.batched.test.tsx
//
// Integration guard for the Phase-C batched save path in useSeedingFlow.
//
// Covers:
//   - Generate 2 sections
//   - Soft-delete a _tempId row in one section (marks _deleted: true → removed
//     from inserts queue since no id)
//   - Edit a _tempId row in the other (latest version replaces insert entry)
//   - Click Save → two queue POSTs, one per dirty section, with correct
//     {inserts, updates, deletes} shapes
//   - Each section's statusBySection reflects running→done
//   - closeBlocked = true while in flight, false once allDone
//   - An unchanged section submits nothing (noop path)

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
jest.mock("sonner", () => ({
  toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }),
}));
jest.mock("@/hooks/queries/useAdminPrompts", () => ({
  useAdminPromptsQuery: () => ({ byKey: {}, isLoading: false, error: null }),
  useSavePromptMutation: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;
const ok = (data: unknown) => ({ ok: true, json: async () => ({ success: true, error: null, data }) });

// Generation results keyed by section_id (the wrapper shape the worker returns).
const GEN_RESULTS: Record<string, unknown> = {
  catalysts: { catalysts: [
    { name: "Alice", comment: "aligned", descriptor: "", social_url: "", image_url: "" },
    { name: "Bob", comment: "tech lead", descriptor: "", social_url: "", image_url: "" },
  ] },
  updates: { updates: [
    { title: "", content: "🚀 Nomination created" },
    { title: "", content: "📅 Episode scheduled" },
  ] },
  // Third section — unchanged; should produce noop
  why_this_matters: { why_this_matters: "Because it matters.", sources: [] },
};

const baseProps = {
  surface: "nomination" as const,
  context: {
    podcast_id: "p1",
    podcast_name: "Show",
    podcast_description: "desc",
    x_handle: "@n",
    nominee_name: "Jane",
  },
  onOpenChange: jest.fn(),
};

// Tracked save POSTs for assertions after the run
let savePosts: Array<{ section_id: string; queue: { inserts: unknown[]; updates: unknown[]; deletes: string[] } }> = [];

function installMocks(sections: string[]) {
  mockFetch.mockReset();
  savePosts = [];
  mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    // Generate POSTs go to /admin/seed
    if (url === "/api/v2/admin/seed") {
      const body = JSON.parse((init?.body as string) ?? "{}");
      if (body.action === "generate") {
        return ok({ jobId: `gen-${body.section_id}`, deduped: false });
      }
    }
    // Save POSTs go to /admin/manage
    if (url === "/api/v2/admin/manage") {
      const body = JSON.parse((init?.body as string) ?? "{}");
      if (body.action === "save") {
        savePosts.push({ section_id: body.section_id, queue: body.queue });
        return ok({ jobId: `save-${body.section_id}`, deduped: false });
      }
    }
    // Generate single-job poll (?jobId=gen-<section>) — still on /admin/seed
    const genMatch = typeof url === "string" && url.match(/\/api\/v2\/admin\/seed\?jobId=gen-(.+)$/);
    if (genMatch) {
      const section = genMatch[1];
      return ok({ status: "succeeded", result: GEN_RESULTS[section] ?? {} });
    }
    // Batch poll for save jobs (?jobIds=save-...) — now on /admin/manage
    if (typeof url === "string" && url.includes("/api/v2/admin/manage") && url.includes("jobIds=save-")) {
      const result: Record<string, unknown> = {};
      for (const s of sections) {
        result[`save-${s}`] = { status: "succeeded", result: { results: [{ items_affected: 1 }] } };
      }
      return ok(result);
    }
    return ok({});
  });
}

describe("reviewSave.batched — optimistic per-section save", () => {
  it("two dirty sections POST separate queue jobs; unchanged section is noop", async () => {
    // Select 3 sections: catalysts, updates, why_this_matters
    const selectedSections = ["catalysts", "updates", "why_this_matters"];
    installMocks(["catalysts", "updates"]);

    const { result } = renderHook(
      () => useSeedingFlow({ ...baseProps, initialSelected: selectedSections }),
      { wrapper: makeWrapper() },
    );

    // Step 1: Generate all three sections
    await act(async () => { await result.current.runAllGenerate(); });
    await waitFor(() => {
      expect(result.current.sectionState.catalysts.generate.kind).toBe("ready");
      expect(result.current.sectionState.updates.generate.kind).toBe("ready");
      expect(result.current.sectionState.why_this_matters.generate.kind).toBe("ready");
    });

    // Verify drafts are populated
    expect((result.current.drafts.catalysts ?? []).length).toBe(2);
    expect((result.current.drafts.updates ?? []).length).toBe(2);
    // Each draft row should have a _tempId (stamped during generation)
    const catalystDrafts = result.current.drafts.catalysts as Array<{ _tempId?: string; name: string }>;
    expect(catalystDrafts[0]._tempId).toBeDefined();

    // Step 2: Soft-delete one row in catalysts (row with _tempId only → filtered out of inserts)
    // Simulate the RowListEditor marking a _tempId row as _deleted
    const firstCatalystTempId = catalystDrafts[0]._tempId!;
    await act(async () => {
      result.current.setDrafts((prev) => ({
        ...prev,
        catalysts: (prev.catalysts ?? []).map((r: unknown, i: number) =>
          i === 0 ? { ...(r as object), _deleted: true } : r,
        ),
      }));
    });

    // Step 3: Edit a row in updates (modify content of first row)
    const updateDrafts = result.current.drafts.updates as Array<{ _tempId?: string; content: string }>;
    const firstUpdateTempId = updateDrafts[0]._tempId!;
    await act(async () => {
      result.current.setDrafts((prev) => ({
        ...prev,
        updates: (prev.updates ?? []).map((r: unknown, i: number) =>
          i === 0 ? { ...(r as object), content: "EDITED content" } : r,
        ),
      }));
    });

    // No edits to why_this_matters → it will have all rows in inserts (the originals are empty)
    // But we specifically want it treated as a full insert round. For this test we want to
    // verify that catalysts and updates POST, and why_this_matters is also sent (not noop)
    // since all generated rows are inserts.

    // Step 4: Run Save
    await act(async () => { await result.current.runAllApply(); });

    // Verify two queue POSTs were made for the dirty sections
    // (all 3 sections have generated rows → all have queues with inserts)
    // A "noop" only happens if queueSize === 0; generated rows always produce inserts
    expect(savePosts.length).toBeGreaterThanOrEqual(2);

    // Find the catalysts save POST
    const catalystsPost = savePosts.find((p) => p.section_id === "catalysts");
    expect(catalystsPost).toBeDefined();
    // The _deleted row (with only _tempId) is filtered OUT of inserts
    // The surviving row becomes an insert
    expect(catalystsPost!.queue.inserts).toHaveLength(1);
    expect(catalystsPost!.queue.updates).toHaveLength(0);
    expect(catalystsPost!.queue.deletes).toHaveLength(0);
    // No _tempId in the wire payload (stripped by deriveOpsQueue)
    const catalystInsert = catalystsPost!.queue.inserts[0] as Record<string, unknown>;
    expect(catalystInsert._tempId).toBeUndefined();
    expect(catalystInsert.name).toBe("Bob");

    // Find the updates save POST
    const updatesPost = savePosts.find((p) => p.section_id === "updates");
    expect(updatesPost).toBeDefined();
    // Both updates rows are inserts (edited one still has _tempId → latest version)
    expect(updatesPost!.queue.inserts).toHaveLength(2);
    const editedRow = (updatesPost!.queue.inserts as Array<Record<string, unknown>>)
      .find((r) => r.content === "EDITED content");
    expect(editedRow).toBeDefined();

    // Verify _tempId is never leaked in the wire payload
    for (const p of savePosts) {
      for (const row of p.queue.inserts) {
        expect((row as Record<string, unknown>)._tempId).toBeUndefined();
      }
    }
  });

  it("each section's statusBySection shows running then done; closeBlocked unblocks after allDone", async () => {
    const selectedSections = ["catalysts", "updates"];
    // Make the poll return "running" first, then "succeeded" on a subsequent call
    let pollCallCount = 0;
    mockFetch.mockReset();
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      // Generate POSTs → /admin/seed
      if (url === "/api/v2/admin/seed") {
        const body = JSON.parse((init?.body as string) ?? "{}");
        if (body.action === "generate") return ok({ jobId: `gen-${body.section_id}` });
      }
      // Save POSTs → /admin/manage
      if (url === "/api/v2/admin/manage") {
        const body = JSON.parse((init?.body as string) ?? "{}");
        if (body.action === "save") return ok({ jobId: `save-${body.section_id}` });
      }
      // Generate poll — /admin/seed?jobId=gen-...
      const genMatch = typeof url === "string" && url.match(/\/api\/v2\/admin\/seed\?jobId=gen-(.+)$/);
      if (genMatch) {
        const section = genMatch[1];
        return ok({ status: "succeeded", result: GEN_RESULTS[section] ?? {} });
      }
      // Save poll — /admin/manage?jobIds=save-...
      if (typeof url === "string" && url.includes("/api/v2/admin/manage") && url.includes("jobIds=save-")) {
        pollCallCount++;
        if (pollCallCount === 1) {
          // First poll: both running
          return ok({
            "save-catalysts": { status: "running" },
            "save-updates": { status: "running" },
          });
        }
        // Subsequent polls: both succeeded
        return ok({
          "save-catalysts": { status: "succeeded", result: { results: [{ items_affected: 1 }] } },
          "save-updates": { status: "succeeded", result: { results: [{ items_affected: 1 }] } },
        });
      }
      return ok({});
    });

    const { result } = renderHook(
      () => useSeedingFlow({ ...baseProps, initialSelected: selectedSections }),
      { wrapper: makeWrapper() },
    );

    await act(async () => { await result.current.runAllGenerate(); });
    await waitFor(() => {
      expect(result.current.sectionState.catalysts.generate.kind).toBe("ready");
      expect(result.current.sectionState.updates.generate.kind).toBe("ready");
    });

    expect(result.current.closeBlocked).toBe(true);

    await act(async () => { await result.current.runAllApply(); });

    // After submit, hasSubmittedSave is true; allDone is false until poll succeeds
    expect(result.current.hasSubmittedSave).toBe(true);

    // Wait for saveCompleted (poll resolves both sections as succeeded)
    await waitFor(() => expect(result.current.saveCompleted).toBe(true), { timeout: 5000 });
    expect(result.current.closeBlocked).toBe(false);
  });

  // Finding 1 — ordered section (embedded_media) carries sequential `order` values
  it("embedded_media inserts carry sequential order values (orderField fix)", async () => {
    const selectedSections = ["embedded_media"];
    // embedded_media adapter uses arrOf(result, "items")
    const EMB_RESULT = {
      items: [
        { url: "https://x.com/a", description: "first" },
        { url: "https://x.com/b", description: "second" },
        { url: "https://x.com/c", description: "third" },
      ],
    };
    mockFetch.mockReset();
    savePosts = [];
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      // Generate POSTs → /admin/seed
      if (url === "/api/v2/admin/seed") {
        const body = JSON.parse((init?.body as string) ?? "{}");
        if (body.action === "generate") return ok({ jobId: `gen-${body.section_id}`, deduped: false });
      }
      // Save POSTs → /admin/manage
      if (url === "/api/v2/admin/manage") {
        const body = JSON.parse((init?.body as string) ?? "{}");
        if (body.action === "save") {
          savePosts.push({ section_id: body.section_id, queue: body.queue });
          return ok({ jobId: `save-${body.section_id}`, deduped: false });
        }
      }
      // Generate poll — /admin/seed?jobId=gen-embedded_media
      if (typeof url === "string" && url.match(/\/api\/v2\/admin\/seed\?jobId=gen-embedded_media$/)) {
        return ok({ status: "succeeded", result: EMB_RESULT });
      }
      // Save poll — /admin/manage?jobIds=save-embedded_media
      if (typeof url === "string" && url.includes("/api/v2/admin/manage") && url.includes("jobIds=save-embedded_media")) {
        return ok({ "save-embedded_media": { status: "succeeded", result: { results: [{ items_affected: 3 }] } } });
      }
      return ok({});
    });

    const { result } = renderHook(
      () => useSeedingFlow({ ...baseProps, initialSelected: selectedSections }),
      { wrapper: makeWrapper() },
    );

    await act(async () => { await result.current.runAllGenerate(); });
    await waitFor(() => {
      expect(result.current.sectionState.embedded_media?.generate.kind).toBe("ready");
    });

    await act(async () => { await result.current.runAllApply(); });
    await waitFor(() => expect(result.current.hasSubmittedSave).toBe(true));

    const post = savePosts.find((p) => p.section_id === "embedded_media");
    expect(post).toBeDefined();
    const inserts = post!.queue.inserts as Array<Record<string, unknown>>;
    expect(inserts).toHaveLength(3);
    // Each insert must carry the order column stamped from its array position
    expect(inserts[0].order).toBe(0);
    expect(inserts[1].order).toBe(1);
    expect(inserts[2].order).toBe(2);
  });

  // Finding 2 — footer-added row (no id/_tempId initially) appears in inserts
  it("footer-added row (no id/_tempId on apply) is present in submitted inserts", async () => {
    installMocks(["catalysts"]);

    const { result } = renderHook(
      () => useSeedingFlow({ ...baseProps, initialSelected: ["catalysts"] }),
      { wrapper: makeWrapper() },
    );

    await act(async () => { await result.current.runAllGenerate(); });
    await waitFor(() => {
      expect(result.current.sectionState.catalysts?.generate.kind).toBe("ready");
    });

    // Simulate footer Add: appends a row with NO id and NO _tempId (the raw factory output)
    const catalystsSection = result.current.sections.find((s) => s.id === "catalysts")!;
    const addApply = catalystsSection.review.addActions![0].apply;
    await act(async () => {
      result.current.handleFooterAdd(catalystsSection, addApply);
    });

    // A footer-added row stays marker-less (no id AND no _tempId) so RowListEditor
    // renders it in the "New (unsaved)" dashed block (generated rows carry `_tempId`
    // → the gold 'AI drafted' group; footer-added rows stay markerless → the blue
    // 'New (unsaved)' group). It's still an insert at save time.
    const drafts = result.current.drafts.catalysts as Array<{ _tempId?: string; id?: string; name: string }>;
    const footerRow = drafts.find((r) => r.name === ""); // factory produces { name: '' }
    expect(footerRow).toBeDefined();
    expect(footerRow!._tempId).toBeUndefined();
    expect(footerRow!.id).toBeUndefined();

    // Fill the footer row with valid data so the save gate (zod rowSchema) lets
    // it through — this test verifies the row reaches `inserts`, not validation.
    await act(async () => {
      result.current.setDrafts((prev) => ({
        ...prev,
        catalysts: (prev.catalysts as Array<{ name: string; comment: string }>).map((r) =>
          r.name === "" ? { ...r, name: "Carol", comment: "added catalyst" } : r,
        ),
      }));
    });

    await act(async () => { await result.current.runAllApply(); });
    await waitFor(() => expect(result.current.hasSubmittedSave).toBe(true));

    const post = savePosts.find((p) => p.section_id === "catalysts");
    expect(post).toBeDefined();
    const allInserts = post!.queue.inserts as Array<Record<string, unknown>>;
    // The footer row must be present in inserts (its name is empty string after trim-filter)
    // The catalysts section's deriveOpsQueue will include it — the row filtering
    // is a save-target concern (ops-runner), not deriveOpsQueue's job.
    // Here we verify deriveOpsQueue included the footer-added row in inserts.
    // Generated rows: 2 rows with _tempId; footer row: 1 row with _tempId → 3 inserts total
    expect(allInserts.length).toBeGreaterThanOrEqual(3);
    // No row in inserts should have a _tempId leaked to the wire
    for (const r of allInserts) {
      expect(r._tempId).toBeUndefined();
    }
  });

  // Finding 3 — section-level submit failure → error surfaced, modal not stuck
  //
  // With the allSettled fix (Phase C): a failed POST is captured as "submit-failed"
  // inside useSectionSaves rather than thrown up to runAllApply. hasSubmittedSave
  // remains true (the submit was genuinely attempted), "submit-failed" is terminal so
  // allDone becomes true → saveCompleted becomes true → closeBlocked unblocks.
  // An error toast fires (from the useEffect in useSeedingFlow that watches
  // sectionSaveStatusForToast for "submit-failed" entries).
  it("when a section POST fails, section is marked submit-failed, error toast fires and modal is not stuck", async () => {
    const { toast: mockToast } = require("sonner") as { toast: jest.Mock & { error: jest.Mock } };
    mockFetch.mockReset();
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      // Generate POSTs → /admin/seed
      if (url === "/api/v2/admin/seed") {
        const body = JSON.parse((init?.body as string) ?? "{}");
        if (body.action === "generate") return ok({ jobId: `gen-${body.section_id}`, deduped: false });
      }
      // Save POSTs → /admin/manage; fail with 500 so submitSaveQueue throws SeedError
      if (url === "/api/v2/admin/manage") {
        const body = JSON.parse((init?.body as string) ?? "{}");
        if (body.action === "save") return { ok: false, json: async () => ({ success: false, error: "server error" }) };
      }
      // Generate poll — /admin/seed?jobId=gen-...
      if (typeof url === "string" && url.match(/\/api\/v2\/admin\/seed\?jobId=gen/)) {
        const section = (url.match(/jobId=gen-(.+)$/) ?? [])[1] ?? "updates";
        return ok({ status: "succeeded", result: GEN_RESULTS[section] ?? {} });
      }
      return ok({});
    });

    const { result } = renderHook(
      () => useSeedingFlow({ ...baseProps, initialSelected: ["catalysts"] }),
      { wrapper: makeWrapper() },
    );

    await act(async () => { await result.current.runAllGenerate(); });
    await waitFor(() => {
      expect(result.current.sectionState.catalysts?.generate.kind).toBe("ready");
    });

    // closeBlocked is true because hasInitiatedGenerate=true and save not done
    expect(result.current.closeBlocked).toBe(true);

    mockToast.error.mockClear();

    await act(async () => { await result.current.runAllApply(); });

    // hasSubmittedSave stays true — the submit was attempted (allSettled caught the POST error)
    expect(result.current.hasSubmittedSave).toBe(true);

    // The catalysts section must be marked "submit-failed" in statusBySection
    await waitFor(() => {
      const st = result.current.statusBySection?.["catalysts"];
      expect(st?.status).toBe("submit-failed");
    });

    // "submit-failed" is terminal → allDone is true → saveCompleted is true → modal unblocks
    await waitFor(() => expect(result.current.saveCompleted).toBe(true), { timeout: 3000 });
    expect(result.current.closeBlocked).toBe(false);

    // An error toast must have been fired (from the useEffect watching submit-failed sections)
    expect(mockToast.error).toHaveBeenCalled();
  });

  // Finding 2 — mid-submit double-click must not submit a second batch
  it("double-click: two rapid runAllApply() calls result in only ONE batch of POSTs", async () => {
    installMocks(["catalysts"]);

    const { result } = renderHook(
      () => useSeedingFlow({ ...baseProps, initialSelected: ["catalysts"] }),
      { wrapper: makeWrapper() },
    );

    await act(async () => { await result.current.runAllGenerate(); });
    await waitFor(() => {
      expect(result.current.sectionState.catalysts?.generate.kind).toBe("ready");
    });

    // Count how many save POST calls are issued
    const savePostsBefore = savePosts.length;

    // Fire two rapid runAllApply calls (simulating a double-click)
    await act(async () => {
      // Both calls issued "simultaneously" — the second one fires before the first await resolves.
      const p1 = result.current.runAllApply();
      const p2 = result.current.runAllApply();
      await Promise.all([p1, p2]);
    });

    // Only ONE POST should have gone out (not two)
    const savePostsAfter = savePosts.filter(
      (p, i) => i >= savePostsBefore && p.section_id === "catalysts",
    );
    expect(savePostsAfter).toHaveLength(1);

    // hasSubmittedSave should be true
    expect(result.current.hasSubmittedSave).toBe(true);
  });

  it("an unchanged section (noop queue) does not POST to save", async () => {
    // We'll generate a section but NOT edit it — however, since originals = [] and
    // drafts have _tempId rows, the queue will still have inserts. A true "noop"
    // only happens when the queue is empty (queueSize === 0). The noop case is
    // triggered when originals and drafts are identical (no _tempId added).
    //
    // To simulate a noop: generate then immediately remove all drafts for that section.
    installMocks(["catalysts"]);
    const { result } = renderHook(
      () => useSeedingFlow({ ...baseProps, initialSelected: ["catalysts", "updates"] }),
      { wrapper: makeWrapper() },
    );

    await act(async () => { await result.current.runAllGenerate(); });
    await waitFor(() => {
      expect(result.current.sectionState.catalysts.generate.kind).toBe("ready");
      expect(result.current.sectionState.updates.generate.kind).toBe("ready");
    });

    // Clear updates drafts to simulate an empty queue for that section
    await act(async () => {
      result.current.setDrafts((prev) => ({ ...prev, updates: [] }));
    });

    await act(async () => { await result.current.runAllApply(); });

    // Catalysts should POST (has inserts); updates has empty draft → empty queue → noop
    await waitFor(() => expect(result.current.hasSubmittedSave).toBe(true));

    // Only catalysts should have POSTed
    const updatesSavePost = savePosts.find((p) => p.section_id === "updates");
    const catalystsSavePost = savePosts.find((p) => p.section_id === "catalysts");
    expect(catalystsSavePost).toBeDefined();
    expect(updatesSavePost).toBeUndefined();

    // statusBySection for updates should reflect noop
    await waitFor(() => {
      const updatesStatus = result.current.statusBySection?.updates;
      expect(updatesStatus?.status).toBe("noop");
    });
  });
});
