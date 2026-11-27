import { renderHook, waitFor, act } from "@testing-library/react";
import { SWRConfig } from "swr";
import React from "react";
import { useExploreFeaturedNominations } from "../useExploreFeaturedNominations";

jest.mock("@/utils/auth", () => ({
  getFEAccessToken: jest.fn(() => Promise.resolve("mock-token")),
}));

const createWrapper = () => {
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(SWRConfig, { value: { provider: () => new Map() } }, children);
  Wrapper.displayName = "SWRTestWrapper";
  return Wrapper;
};

const mockFetch = jest.fn();
global.fetch = mockFetch as any;

describe("useExploreFeaturedNominations", () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it("loads featured nominations", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { nominations: [{ x_handle: "alice", top_podcast_id: "pod-1", position: 1 }] },
      }),
    });

    const { result } = renderHook(() => useExploreFeaturedNominations(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.nominations).toHaveLength(1);
    expect(result.current.nominations[0].x_handle).toBe("alice");
    expect(mockFetch).toHaveBeenCalledWith("/api/v2/explore/featured-nominations");
  });

  it("save() PUTs with Bearer token and re-mutates", async () => {
    // initial GET
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { nominations: [] } }),
    });
    // PUT
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { nominations: [{ x_handle: "alice", top_podcast_id: "pod-1", position: 1 }] },
      }),
    });

    const { result } = renderHook(() => useExploreFeaturedNominations(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.save([{ position: 1, podcast_id: "00000000-0000-0000-0000-000000000001", x_handle: "alice" }]);
    });

    const putCall = mockFetch.mock.calls.find(([, init]) => (init as RequestInit)?.method === "PUT");
    expect(putCall).toBeDefined();
    const [, init] = putCall!;
    expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer mock-token" });
    expect(JSON.parse((init as any).body)).toEqual({
      items: [{ position: 1, podcast_id: "00000000-0000-0000-0000-000000000001", x_handle: "alice" }],
    });

    // After save, the hook's cached nominations should reflect the server's response.
    await waitFor(() => expect(result.current.nominations).toHaveLength(1));
    expect(result.current.nominations[0].x_handle).toBe("alice");
  });

  it("save() throws on non-ok response", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { nominations: [] } }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false, error: "nope" }),
    });

    const { result } = renderHook(() => useExploreFeaturedNominations(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await expect(
      act(async () => {
        await result.current.save([]);
      }),
    ).rejects.toThrow("nope");
  });
});
