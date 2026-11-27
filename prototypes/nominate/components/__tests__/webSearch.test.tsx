import { createRef } from "react";
import { act, render, renderHook, screen } from "@testing-library/react";
import { useWebPeople, WEB_IDLE_MS, type WebSearchState } from "../webSearch";
import { SelectRail, type RailItem, type RailWeb } from "../SelectRail";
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

function respond(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body };
}

const fetchMock = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  window.sessionStorage.clear();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  jest.useRealTimers();
});

/** Let the debounce elapse and the mocked fetch resolve. */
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

describe("SelectRail web lane", () => {
  const ITEMS: RailItem[] = [
    { key: "eric-erlandson", name: "Eric Erlandson", meta: null, src: "", initials: "EE" },
    { key: "eric-adams", name: "Mayor Eric Adams", meta: null, src: "", initials: "ME" },
  ];

  function web(state: Partial<WebSearchState>): RailWeb {
    return {
      state: {
        people: [],
        loading: false,
        searched: true,
        searchId: "",
        failed: false,
        limited: false,
        notice: null,
        ...state,
      },
      onPick: () => {},
      initialsOf: (n) => n.slice(0, 2),
      imageSrc: (u) => u,
    };
  }

  function renderRail(railWeb: RailWeb) {
    return render(
      <SelectRail
        side="speaker"
        label="Speakers"
        placeholder="Search"
        searchLabel="Search speakers"
        query="erich neumann"
        onQuery={() => {}}
        items={ITEMS}
        onPick={() => {}}
        settled={false}
        inputRef={createRef<HTMLInputElement>()}
        tab="trending"
        onTab={() => {}}
        emptyFavorites=""
        pulse={false}
        pulseKey={0}
        web={railWeb}
      />,
    );
  }

  it("puts From the web above the near-miss dLogos names", () => {
    renderRail(web({ people: [PERSON], searchId: "s1" }));
    const webHead = screen.getByText("From the web");
    const webPick = screen.getByRole("button", { name: "Pick Erich Neumann from the web" });
    const localHead = screen.getByText("On dLogos");
    const firstLocal = screen.getByRole("button", { name: "Pick Eric Erlandson" });
    const before = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(webHead, firstLocal)).toBe(true);
    expect(before(webPick, localHead)).toBe(true);
    expect(before(localHead, firstLocal)).toBe(true);
  });

  it("shows the failure notice, not 'Nobody found'", () => {
    renderRail(web({ failed: true, notice: "Couldn't search the web right now." }));
    expect(screen.getByRole("status")).toHaveTextContent("Couldn't search the web right now.");
    expect(screen.queryByText(/Nobody found/)).toBeNull();
  });
});
