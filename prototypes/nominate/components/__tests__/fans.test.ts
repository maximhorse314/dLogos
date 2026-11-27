import { renderHook, waitFor } from "@testing-library/react";
import { useNominationFans } from "../fans";

const IDLE = { fans: [], total: 0, loading: false };
const LOADING = { fans: [], total: 0, loading: true };

function answer(body: unknown) {
  return Promise.resolve({ json: () => Promise.resolve(body) } as Response);
}

const supporters = {
  data: { supporters: [{ id: "p1", name: "Ada Lovelace", imageUrl: "https://x/a.png" }], total: 7 },
};
const ada = { id: "p1", name: "Ada Lovelace", imageUrl: "https://x/a.png", initials: "AL" };

describe("useNominationFans", () => {
  const fetchMock = jest.fn();
  const realFetch = global.fetch;
  afterAll(() => {
    global.fetch = realFetch;
  });
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it("stays idle and asks nothing when disabled or missing a pairing", () => {
    const { result, rerender } = renderHook(
      ({ slug, handle, enabled }) => useNominationFans(slug, handle, enabled),
      { initialProps: { slug: "jre" as string | null, handle: "ada" as string | null, enabled: false } }
    );
    expect(result.current).toEqual(IDLE);
    rerender({ slug: null, handle: "ada", enabled: true });
    expect(result.current).toEqual(IDLE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("loads, then shows the fans and the full total", async () => {
    fetchMock.mockReturnValue(answer(supporters));
    const { result } = renderHook(() => useNominationFans("jre", "ada", true, 5));
    expect(result.current).toEqual(LOADING);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toEqual({ fans: [ada], total: 7, loading: false });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/prototypes/nominate-supporters?slug=jre&handle=ada&limit=5",
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  it("degrades a failed request to no faces, not an error", async () => {
    fetchMock.mockReturnValue(Promise.reject(new Error("offline")));
    const { result } = renderHook(() => useNominationFans("jre", "ada", true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toEqual(IDLE);
  });

  it("shows loading again for a new pairing and aborts the old request", async () => {
    fetchMock.mockReturnValue(answer(supporters));
    const { result, rerender } = renderHook(({ handle }) => useNominationFans("jre", handle, true), {
      initialProps: { handle: "ada" },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    fetchMock.mockReturnValue(new Promise(() => {}));
    rerender({ handle: "grace" });
    expect(result.current).toEqual(LOADING);
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal?.aborted).toBe(true);
  });

  it("asks again, from empty, when the same pairing is turned off and on", async () => {
    fetchMock.mockReturnValue(answer(supporters));
    const { result, rerender } = renderHook(({ enabled }) => useNominationFans("jre", "ada", enabled), {
      initialProps: { enabled: true },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    rerender({ enabled: false });
    expect(result.current).toEqual(IDLE);
    rerender({ enabled: true });
    expect(result.current).toEqual(LOADING);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
