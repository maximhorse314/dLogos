import React from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mint = jest.fn();
jest.mock("@/app/_shared/search/actions", () => ({ mintWebPersonAction: (...a: unknown[]) => mint(...a) }));

import { useCreateNomineeFromWeb } from "../useCreateNomineeFromWeb";

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => mint.mockReset());

test("mints through the Server Action and returns its data", async () => {
  const data = { created: true, profile: { id: "p1", slug: "ada", x_handle: null } };
  mint.mockResolvedValue({ success: true, data, message: "Added to dLogos.", error: null });
  const { result } = renderHook(() => useCreateNomineeFromWeb(), { wrapper });
  let out: unknown;
  await act(async () => {
    out = await result.current.mutateAsync({ search_id: "s1", person_key: "pk-1", surface: "admin_hosts" });
  });
  expect(mint).toHaveBeenCalledWith({ searchId: "s1", personKey: "pk-1", force: undefined, surface: "admin_hosts" });
  expect(out).toEqual(data);
});

test("a refused mint is an error carrying the user-facing message", async () => {
  mint.mockResolvedValue({ success: false, data: null, message: "This search expired. Please search again.", error: "web_search_expired" });
  const { result } = renderHook(() => useCreateNomineeFromWeb(), { wrapper });
  await act(async () => {
    await expect(result.current.mutateAsync({ search_id: "s1", person_key: "pk-1", force: true, surface: "engage_picker" })).rejects.toThrow(
      "This search expired. Please search again.",
    );
  });
});
