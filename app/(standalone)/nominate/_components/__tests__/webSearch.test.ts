import { act, renderHook } from "@testing-library/react";
import { useWebPeople, WEB_IDLE_MS } from "../hooks/webSearch";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";
import {
  WEB_SEARCH_LIMIT_MESSAGE,
  WEB_SEARCH_SESSION_LIMIT,
  webSearchesUsed,
} from "@/lib/people-search/webSearchBudget";

const PERSON: CachedWebPerson = {
  name: "Erich Neumann",
  headline: "Analytical psychologist, Carl Jung student",
  profiles: [],
  person_key: "k1",
};

/** The action's envelope for what the route used to answer. */
function respond(body: { success: boolean; message?: string; error?: string; data?: { people: CachedWebPerson[]; search_id: string } }, _ok = true, _status = 200) {
  return { ...body, data: body.data ? { people: body.data.people, searchId: body.data.search_id } : undefined };
}

const fetchMock = jest.fn();
jest.mock("../../_lib/webPeopleActions", () => ({ searchWebPeopleAction: (...args: unknown[]) => fetchMock(...args) }));

beforeEach(() => {
  jest.useFakeTimers();
  window.sessionStorage.clear();
  fetchMock.mockReset();
});

afterEach(() => {
  jest.useRealTimers();
});

/** Let the debounce elapse and the mocked action resolve. */
async function settle(ms = WEB_IDLE_MS) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("useWebPeople", () => {
  it("waits for the idle time before sending, then spends one search", async () => {
    fetchMock.mockResolvedValue(respond({ success: true, data: { people: [PERSON], search_id: "s1" } }));
    const { result } = renderHook(() => useWebPeople("erich neumann", true));

    await act(async () => {
      jest.advanceTimersByTime(450);
    });
    // The old 450ms debounce fired on half-typed names; nothing is sent yet.
    expect(fetchMock).not.toHaveBeenCalled();

    await settle(WEB_IDLE_MS - 450);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.people).toHaveLength(1);
    expect(result.current.failed).toBe(false);
    expect(webSearchesUsed()).toBe(1);
  });

  it("says the search failed, in the route's own words, instead of 'nobody found'", async () => {
    fetchMock.mockResolvedValue(
      respond({ success: false, error: "web_people_search_failed", message: "Couldn't search the web right now." }, false, 500),
    );
    const { result } = renderHook(() => useWebPeople("jacob coxon", true));
    await settle();
    expect(result.current.failed).toBe(true);
    expect(result.current.notice).toBe("Couldn't search the web right now.");
    expect(result.current.people).toEqual([]);
  });

  it("falls back to a plain line when the request itself throws", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const { result } = renderHook(() => useWebPeople("dana white", true));
    await settle();
    expect(result.current.failed).toBe(true);
    expect(result.current.notice).toBe("Couldn't search the web right now.");
  });

  it("sends nothing once the session's searches are spent, and says why", async () => {
    window.sessionStorage.setItem("dlogos_web_searches_this_session", String(WEB_SEARCH_SESSION_LIMIT));
    const { result } = renderHook(() => useWebPeople("somebody new", true));
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.limited).toBe(true);
    expect(result.current.notice).toBe(WEB_SEARCH_LIMIT_MESSAGE);
  });

  it("does not spend again when a name already found is typed again", async () => {
    fetchMock.mockResolvedValue(respond({ success: true, data: { people: [PERSON], search_id: "s2" } }));
    const first = renderHook(() => useWebPeople("carl gustav jung", true));
    await settle();
    first.unmount();
    expect(webSearchesUsed()).toBe(1);

    const again = renderHook(() => useWebPeople("Carl  Gustav Jung", true));
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(webSearchesUsed()).toBe(1);
    expect(again.result.current.people).toHaveLength(1);
  });
});
