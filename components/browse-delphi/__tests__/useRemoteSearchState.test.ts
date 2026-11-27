import { act, renderHook } from "@testing-library/react";
import { useRemoteSearch } from "../useRemoteSearch";

/**
 * The searching flag is set while rendering the new query (no setState in an effect): on from the
 * first keystroke, off and empty for a query too short to send.
 */
describe("useRemoteSearch state", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { podcasts: [{ id: "p1", name: "Pod", slug: "pod" }] } }),
    })) as unknown as typeof fetch;
  });
  afterEach(() => jest.useRealTimers());

  it("starts empty for a short query and searching for a long one", () => {
    expect(renderHook(() => useRemoteSearch("a", "podcasts")).result.current.isSearching).toBe(false);
    expect(renderHook(() => useRemoteSearch("ab", "podcasts")).result.current.isSearching).toBe(true);
  });

  it("is searching from the keystroke, lands results, and empties again below two characters", async () => {
    const { result, rerender } = renderHook(({ q }) => useRemoteSearch(q, "podcasts"), { initialProps: { q: "" } });
    expect(result.current).toMatchObject({ isSearching: false, podcasts: [] });

    rerender({ q: "po" });
    expect(result.current.isSearching).toBe(true);
    expect(global.fetch).not.toHaveBeenCalled(); // debounced

    await act(async () => {
      jest.runOnlyPendingTimers();
    });
    expect(result.current).toMatchObject({ isSearching: false, activeQuery: "po" });
    expect(result.current.podcasts).toHaveLength(1);

    rerender({ q: "p" });
    expect(result.current).toMatchObject({ isSearching: false, podcasts: [], activeQuery: "" });
  });
});
