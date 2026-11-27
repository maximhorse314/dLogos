import { renderHook, act, waitFor } from "@testing-library/react";
import { useCatalystRally } from "../useCatalystRally";

const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

describe("useCatalystRally", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    window.localStorage.clear();
  });

  it("posts a rally with a stable browser id and returns updated count", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { rally_count: 4 }, error: null }),
    });

    const { result } = renderHook(() =>
      useCatalystRally({
        podcastId: "pod-1",
        xHandle: "guest",
        catalystId: "cat-1",
      })
    );

    await act(async () => {
      await result.current.rally();
    });

    await waitFor(() => expect(result.current.rallyCount).toBe(4));

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/v2/podcasts/pod-1/nominations/guest/catalysts/cat-1/rally");
    const body = JSON.parse((init as RequestInit).body as string);
    expect(typeof body.dedupe_key).toBe("string");
    expect(body.dedupe_key.length).toBeGreaterThanOrEqual(8);

    // Subsequent rally reuses the same browser id (stable across calls).
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { rally_count: 4 }, error: null }),
    });
    await act(async () => {
      await result.current.rally();
    });
    const secondBody = JSON.parse((mockFetch.mock.calls[1][1] as RequestInit).body as string);
    expect(secondBody.dedupe_key).toBe(body.dedupe_key);
  });
});
