import { act, renderHook, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import React from "react";
import { useTopicEngagement } from "../useTopicEngagement";

// Mock useAuthState
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: jest.fn(() => ({
    userSignedIn: true,
    userInfo: { id: "user-123" },
  })),
}));

// Mock getFEAccessToken
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: jest.fn(() => Promise.resolve("mock-access-token")),
}));

import { useAuthState } from "@/hooks/useAuthState";
import { getFEAccessToken } from "@/utils/auth";

// Wrapper to clear SWR cache between tests
const createWrapper = () => {
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(SWRConfig, { value: { provider: () => new Map() } }, children);

  Wrapper.displayName = "SWRTestWrapper";

  return Wrapper;
};

// Mock fetch globally
const mockFetch = jest.fn();
global.fetch = mockFetch;

describe("useTopicEngagement", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch.mockReset();
    (getFEAccessToken as jest.Mock).mockResolvedValue("mock-access-token");
  });

  it("returns empty map when disabled", async () => {
    const { result } = renderHook(
      () =>
        useTopicEngagement({
          nominations: [{ podcastId: "pod1", speakerXHandle: "handle1" }],
          enabled: false,
        }),
      { wrapper: createWrapper() }
    );

    expect(result.current.engagements.size).toBe(0);
    expect(result.current.isLoading).toBe(false);
    // The access-token read still settles (a state update): inside act, and still no fetch.
    await act(async () => {});
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns empty map when nominations array is empty", async () => {
    const { result } = renderHook(
      () =>
        useTopicEngagement({
          nominations: [],
          enabled: true,
        }),
      { wrapper: createWrapper() }
    );

    expect(result.current.engagements.size).toBe(0);
    expect(result.current.isLoading).toBe(false);
    // The access-token read still settles (a state update): inside act, and still no fetch.
    await act(async () => {});
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns empty map when user is not signed in", () => {
    (useAuthState as jest.Mock).mockReturnValue({
      userSignedIn: false,
      userInfo: null,
    });

    const { result } = renderHook(
      () =>
        useTopicEngagement({
          nominations: [{ podcastId: "pod1", speakerXHandle: "handle1" }],
          enabled: true,
        }),
      { wrapper: createWrapper() }
    );

    expect(result.current.engagements.size).toBe(0);
    expect(result.current.isLoading).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("fetches engagement data when enabled and user is signed in", async () => {
    (useAuthState as jest.Mock).mockReturnValue({
      userSignedIn: true,
      userInfo: { id: "user-123" },
    });

    mockFetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          success: true,
          data: {
            engagements: { "pod1:handle1": true, "pod1:handle2": false },
          },
        }),
    });

    const { result } = renderHook(
      () =>
        useTopicEngagement({
          nominations: [
            { podcastId: "pod1", speakerXHandle: "handle1" },
            { podcastId: "pod1", speakerXHandle: "handle2" },
          ],
          enabled: true,
        }),
      { wrapper: createWrapper() }
    );

    await waitFor(() => {
      expect(result.current.engagements.size).toBeGreaterThan(0);
    });

    expect(result.current.engagements.get("pod1:handle1")).toBe(true);
    expect(result.current.engagements.get("pod1:handle2")).toBe(false);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("/api/v2/topics/engagement?nominations="),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer mock-access-token",
        }),
      })
    );
  });

  it("handles API errors gracefully", async () => {
    (useAuthState as jest.Mock).mockReturnValue({
      userSignedIn: true,
      userInfo: { id: "user-123" },
    });

    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
    });

    const { result } = renderHook(
      () =>
        useTopicEngagement({
          nominations: [{ podcastId: "pod1", speakerXHandle: "handle1" }],
          enabled: true,
        }),
      { wrapper: createWrapper() }
    );

    // Wait for the fetch to complete
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalled();
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Should return empty map on error, not crash
    expect(result.current.engagements.size).toBe(0);
  });

  it("correctly encodes nominations in URL", async () => {
    (useAuthState as jest.Mock).mockReturnValue({
      userSignedIn: true,
      userInfo: { id: "user-123" },
    });

    mockFetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          success: true,
          data: { engagements: {} },
        }),
    });

    const { result } = renderHook(
      () =>
        useTopicEngagement({
          nominations: [{ podcastId: "pod-123", speakerXHandle: "user_handle" }],
          enabled: true,
        }),
      { wrapper: createWrapper() }
    );

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalled();
    });
    // Let the response land (a state update) before the test ends.
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const calledUrl = mockFetch.mock.calls[0][0];
    expect(calledUrl).toContain("pod-123%3Auser_handle");
  });

  it("provides a mutate function to refresh data", async () => {
    (useAuthState as jest.Mock).mockReturnValue({
      userSignedIn: true,
      userInfo: { id: "user-123" },
    });

    mockFetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          success: true,
          data: { engagements: { "pod1:handle1": false } },
        }),
    });

    const { result } = renderHook(
      () =>
        useTopicEngagement({
          nominations: [{ podcastId: "pod1", speakerXHandle: "handle1" }],
          enabled: true,
        }),
      { wrapper: createWrapper() }
    );

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalled();
    });
    // Let the response land (a state update) before the test ends.
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.mutate).toBeDefined();
    expect(typeof result.current.mutate).toBe("function");
  });

  it("provides setEngaged function for optimistic updates", async () => {
    (useAuthState as jest.Mock).mockReturnValue({
      userSignedIn: true,
      userInfo: { id: "user-123" },
    });

    mockFetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          success: true,
          data: { engagements: { "pod1:handle1": false } },
        }),
    });

    const { result } = renderHook(
      () =>
        useTopicEngagement({
          nominations: [{ podcastId: "pod1", speakerXHandle: "handle1" }],
          enabled: true,
        }),
      { wrapper: createWrapper() }
    );

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalled();
    });
    // Let the response land (a state update) before the test ends.
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.setEngaged).toBeDefined();
    expect(typeof result.current.setEngaged).toBe("function");
  });
});
