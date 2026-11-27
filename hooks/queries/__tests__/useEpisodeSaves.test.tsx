import React from "react";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEpisodeSaves, useToggleEpisodeSave } from "../useEpisodeSaves";

const mockFetch = jest.fn();
jest.mock("@/hooks/episodeApi", () => ({
  episodeApiFetch: (...args: unknown[]) => mockFetch(...args),
}));
const mockCapture = jest.fn();
jest.mock("@/utils/analytics", () => ({
  captureEvent: (...args: unknown[]) => mockCapture(...args),
}));
let signedIn = true;
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: signedIn }),
}));

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  signedIn = true;
});

test("fetches saves when signed in", async () => {
  mockFetch.mockResolvedValueOnce({ watchlist: false, favorite: true });
  const { result } = renderHook(() => useEpisodeSaves("ep-1"), { wrapper });
  await waitFor(() => expect(result.current.data).toEqual({ watchlist: false, favorite: true }));
  expect(mockFetch).toHaveBeenCalledWith("/api/v2/episodes/ep-1/saves");
});

test("does not fetch when signed out", async () => {
  signedIn = false;
  renderHook(() => useEpisodeSaves("ep-1"), { wrapper });
  await new Promise((r) => setTimeout(r, 20));
  expect(mockFetch).not.toHaveBeenCalled();
});

test("toggle applies optimistic flip, posts, and fires the analytics event", async () => {
  mockFetch.mockResolvedValueOnce({ watchlist: false, favorite: false }); // initial GET
  mockFetch.mockResolvedValueOnce(undefined); // POST
  mockFetch.mockResolvedValueOnce({ watchlist: false, favorite: true }); // refetch
  const { result } = renderHook(
    () => ({ q: useEpisodeSaves("ep-1"), m: useToggleEpisodeSave("ep-1") }),
    { wrapper }
  );
  await waitFor(() => expect(result.current.q.data).toBeDefined());
  act(() => result.current.m.mutate({ kind: "favorite", surface: "episode_card" }));
  await waitFor(() => expect(result.current.q.data?.favorite).toBe(true)); // optimistic
  await waitFor(() =>
    expect(mockFetch).toHaveBeenCalledWith("/api/v2/episodes/ep-1/saves", {
      method: "POST",
      body: JSON.stringify({ kind: "favorite" }),
    })
  );
  expect(mockCapture).toHaveBeenCalledWith("episode_v1:save_toggled", {
    episode_id: "ep-1",
    kind: "favorite",
    active: true,
    surface: "episode_card",
  });
});

test("toggle rolls back the optimistic flip on error", async () => {
  mockFetch.mockResolvedValueOnce({ watchlist: false, favorite: true }); // initial GET
  mockFetch.mockRejectedValueOnce(new Error("boom")); // DELETE fails
  mockFetch.mockResolvedValueOnce({ watchlist: false, favorite: true }); // refetch on settle
  const { result } = renderHook(
    () => ({ q: useEpisodeSaves("ep-1"), m: useToggleEpisodeSave("ep-1") }),
    { wrapper }
  );
  await waitFor(() => expect(result.current.q.data?.favorite).toBe(true));
  act(() => result.current.m.mutate({ kind: "favorite", surface: "episode_hero" }));
  await waitFor(() => expect(result.current.m.isError).toBe(true));
  expect(result.current.q.data?.favorite).toBe(true); // rolled back
});
