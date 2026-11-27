// hooks/queries/__tests__/useSectionSaves.pageConfig.test.tsx
//
// Verifies the page_config discriminated-union branch in useSectionSaves:
//  - a { sectionId, pageConfig, ctx } input POSTs to /api/v2/admin/manage
//  - the returned jobId is polled via the manage endpoint
//  - statusBySection reflects "succeeded" once the poll resolves

import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { useSectionSaves } from "../useSectionSaves";
// The seeding Server Actions over this test's fake backend (a fetch mock).
jest.mock("@/app/_shared/admin/seedingActions", () => require("@/components/admin/seeding/__tests__/helpers/seedingActionsOverFetch"));

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

beforeEach(() => {
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      return { ok: true, json: async () => ({ success: true, data: { jobId: "pc-job" } }) } as Response;
    }
    return { ok: true, json: async () => ({ success: true, data: { "pc-job": { status: "succeeded" } } }) } as Response;
  }) as unknown as typeof fetch;
});

it("submits a page_config input and resolves via the manage poll", async () => {
  const { result } = renderHook(() => useSectionSaves("tok"), { wrapper });
  await act(async () => {
    await result.current.submit([
      { sectionId: "page_config", pageConfig: { hidden: true, sections: [] }, ctx: { podcast_id: "p", x_handle: "@j" } },
    ]);
  });
  await waitFor(() => expect(result.current.statusBySection["page_config"]?.status).toBe("succeeded"));
  const postCall = (global.fetch as jest.Mock).mock.calls.find((c) => c[1]?.method === "POST");
  expect(postCall[0]).toContain("/api/v2/admin/manage");
});
