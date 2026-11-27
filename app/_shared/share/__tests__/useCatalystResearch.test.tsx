import { act, renderHook, waitFor } from "@testing-library/react";
import { CATALYST_RESEARCH_POLL_INTERVAL_MS } from "@/constants/catalystResearch";
import type { TagCatalyst } from "@/lib/nominate/liveData";

const requestResearch = jest.fn();
const loadCatalysts = jest.fn();
jest.mock("../catalystActions", () => ({
  requestCatalystResearchAction: (...a: unknown[]) => requestResearch(...a),
  loadPairCatalystsAction: (...a: unknown[]) => loadCatalysts(...a),
}));

import { catalystsRefetchInterval, useCatalystResearch, useCatalystsAt } from "../useCatalystResearch";

/* The share step's research and polling, over the catalyst Server Actions. */

const speaker = { key: "k", slug: "michael-saylor-62a357", handle: "saylor", name: "Michael Saylor" } as never;
const show = { id: "pod-1", slug: "jre", name: "JRE" } as never;
const pair = { podcastId: "pod-1", nominee: "michael-saylor-62a357" };

afterEach(() => {
  jest.useRealTimers();
  requestResearch.mockReset();
  loadCatalysts.mockReset();
});

const respond = (status: string) => requestResearch.mockResolvedValue({ success: true, data: { status }, error: null });

describe("catalystsRefetchInterval", () => {
  it("polls only while research runs", () => {
    expect(catalystsRefetchInterval(true, "running")).toBe(CATALYST_RESEARCH_POLL_INTERVAL_MS);
    expect(catalystsRefetchInterval(true, null)).toBe(CATALYST_RESEARCH_POLL_INTERVAL_MS);
    expect(catalystsRefetchInterval(true, "done")).toBe(false);
    expect(catalystsRefetchInterval(true, "failed")).toBe(false);
    expect(catalystsRefetchInterval(false, "running")).toBe(false);
  });
});

describe("useCatalystResearch", () => {
  it("does nothing until triggered", () => {
    respond("claimed");
    renderHook(() => useCatalystResearch(speaker, show, false));
    expect(requestResearch).not.toHaveBeenCalled();
  });

  it("asks once per pairing, by show id and guest slug, and reports a start time when research runs", async () => {
    respond("claimed");
    const { result, rerender } = renderHook(({ t }) => useCatalystResearch(speaker, show, t), { initialProps: { t: true } });
    await waitFor(() => expect(result.current).not.toBeNull());
    rerender({ t: true });
    expect(requestResearch).toHaveBeenCalledTimes(1);
    expect(requestResearch).toHaveBeenCalledWith(pair);
  });

  it("stays null when nothing runs (the nomination is ready), and on a failed ask", async () => {
    respond("ready");
    const { result } = renderHook(() => useCatalystResearch(speaker, show, true));
    await waitFor(() => expect(requestResearch).toHaveBeenCalledTimes(1));
    expect(result.current).toBeNull();
    requestResearch.mockRejectedValue(new Error("offline"));
    const failed = renderHook(() => useCatalystResearch({ ...(speaker as object), slug: "other-guest" } as never, show, true));
    await waitFor(() => expect(requestResearch).toHaveBeenCalledTimes(2));
    expect(failed.result.current).toBeNull();
  });

  it("never fires for a web pick or a guest without a profile slug", () => {
    respond("claimed");
    renderHook(() => useCatalystResearch({ key: "web:x", slug: "", handle: "", name: "X" } as never, show, true));
    renderHook(() => useCatalystResearch({ key: "x", slug: null, handle: "saylor", name: "X" } as never, show, true));
    expect(requestResearch).not.toHaveBeenCalled();
  });
});

describe("useCatalystsAt", () => {
  const initial: TagCatalyst[] = [];
  const row = {
    id: "c1",
    name: "Pete Rizzo",
    descriptor: "Bitcoin journalist",
    comment: "",
    profile: { id: "p1", slug: "pete", first_name: "Pete", last_name: "Rizzo", x_handle: "@pete_rizzo_", image_url: null, bio: "", x_follower_count: 1000 },
  };

  it("keeps the server's catalysts and reads nothing while no research runs", () => {
    const { result } = renderHook(() => useCatalystsAt(pair, null, initial));
    expect(result.current).toEqual({ catalysts: initial, researching: false });
    expect(loadCatalysts).not.toHaveBeenCalled();
  });

  it("shows the placeholder while research runs, then the pills it found, then stops", async () => {
    let status = "running";
    let rows: unknown[] = [];
    loadCatalysts.mockImplementation(async () => ({ success: true, data: { catalysts: rows, researchStatus: status }, error: null }));
    jest.useFakeTimers();
    const { result } = renderHook(() => useCatalystsAt({ ...pair }, 1, initial));
    expect(result.current.researching).toBe(true);
    await act(async () => {});
    expect(loadCatalysts).toHaveBeenCalledTimes(1);
    expect(loadCatalysts).toHaveBeenCalledWith(pair);
    expect(result.current.researching).toBe(true);

    status = "done";
    rows = [row];
    await act(async () => {
      jest.advanceTimersByTime(CATALYST_RESEARCH_POLL_INTERVAL_MS);
    });
    expect(loadCatalysts).toHaveBeenCalledTimes(2);
    expect(result.current.researching).toBe(false);
    expect(result.current.catalysts.map((c) => c.handle)).toEqual(["pete_rizzo_"]);

    await act(async () => {
      jest.advanceTimersByTime(CATALYST_RESEARCH_POLL_INTERVAL_MS * 3);
    });
    expect(loadCatalysts).toHaveBeenCalledTimes(2);
  });
});
