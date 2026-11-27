import React from "react";
import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, prefetch: jest.fn() }), usePathname: () => "/explore", useSearchParams: () => new URLSearchParams() }));
jest.mock("@/hooks/useAuthState", () => ({ useAuthState: () => ({ userSignedIn: false, userInfo: null }) }));
jest.mock("@/app/_shared/favorites/hooks", () => ({
  usePodcastFavorite: () => ({ isFavorited: false, isPending: false, toggleFavorite: jest.fn() }),
  useSpeakerFavorite: () => ({ isFavorited: false, isLoading: false, toggleFavorite: jest.fn() }),
}));
jest.mock("@/app/_shared/auth/SignInDialog", () => ({ SignInDialog: () => null }));
jest.mock("@/app/_shared/search/WebPeopleResults", () => ({ WebPeopleResults: () => null }));
const loadSearchTrending = jest.fn();
const loadSearchSpeakers = jest.fn();
const loadSearchPodcasts = jest.fn();
jest.mock("../shellActions", () => ({
  loadSearchTrending: () => loadSearchTrending(),
  loadSearchSpeakers: () => loadSearchSpeakers(),
  loadSearchPodcasts: () => loadSearchPodcasts(),
  sendFeedback: jest.fn(),
}));

import { resetSearchEmptyStateCache, useSearchEmptyState } from "../searchEmptyState";
import { SearchOverlay } from "../SearchOverlay";

const nominee = { first_name: "Sam", last_name: "Altman", slug: "sam-altman-x", x_handle: "@sama", image_url: null };

// Each row is a Server Action: trending over the content-tier trending read (a `null` nominee is
// skipped), speakers and podcasts over the discovery rankings (hidden nominations already out).
const trending = [
  { nominee_profile_id: "n1", x_handle: "@sama", nominee, podcast: { id: "p1", name: "JRE", slug: "jre", image_url: null } },
  { nominee_profile_id: "n2", x_handle: null, nominee: null, podcast: { id: "p1", name: "JRE", slug: "jre" } },
];
const speakers = [
  { id: "k1", slug: "john-c", xHandle: "jc", name: "John Carmack", imageUrl: null },
  { id: "k2", slug: null, xHandle: "noslug", name: "No Slug", imageUrl: null },
  { id: "k3", slug: null, xHandle: "", name: "Nowhere", imageUrl: null },
];
const podcasts = [{ id: "pc1", slug: "acquired", name: "Acquired", imageUrl: null }];
const FAILED = { success: false, message: "x", error: "failed" };

function rowsOk() {
  loadSearchTrending.mockResolvedValue({ success: true, data: trending });
  loadSearchSpeakers.mockResolvedValue({ success: true, data: speakers });
  loadSearchPodcasts.mockResolvedValue({ success: true, data: podcasts });
}
function rowsFail() {
  for (const action of [loadSearchTrending, loadSearchSpeakers, loadSearchPodcasts]) action.mockResolvedValue(FAILED);
}
const calls = () => [loadSearchTrending, loadSearchSpeakers, loadSearchPodcasts].map((a) => a.mock.calls.length);

beforeAll(() => {
  // jsdom has no layout; the overlay scrolls the selected row into view.
  Element.prototype.scrollIntoView = jest.fn();
});
beforeEach(() => {
  resetSearchEmptyStateCache();
  push.mockClear();
  for (const action of [loadSearchTrending, loadSearchSpeakers, loadSearchPodcasts]) action.mockReset();
  rowsOk();
});

describe("useSearchEmptyState (⌘K empty state)", () => {
  it("does not load while the overlay is closed", () => {
    renderHook(() => useSearchEmptyState(false));
    expect(calls()).toEqual([0, 0, 0]);
  });

  it("builds the three rows, speakers by slug first", async () => {
    const { result } = renderHook(() => useSearchEmptyState(true));
    await waitFor(() => expect(result.current.podcasts).toHaveLength(1));
    await waitFor(() => expect(result.current.speakers).toHaveLength(2));

    expect(result.current.nominations).toEqual([
      expect.objectContaining({ name: "Sam Altman", target: { href: "/podcasts/jre/guests/sam-altman-x" } }),
    ]);
    expect(result.current.speakers.map((t) => t.target)).toEqual([
      { href: "/profiles/john-c" },
      // No slug: only the Pages profile can open it. Neither slug nor handle: no tile.
      { href: "/profiles/noslug", hard: true },
    ]);
    expect(result.current.podcasts[0]).toEqual(
      expect.objectContaining({ name: "Acquired", target: { href: "/podcasts/acquired" }, image: "/images/podcast_banner.png" }),
    );
    expect(calls()).toEqual([1, 1, 1]);
  });

  it("gives nomination tiles the show's artwork as a corner badge, and only them", async () => {
    loadSearchTrending.mockResolvedValue({
      success: true,
      data: [
        { ...trending[0], podcast: { id: "p1", name: "JRE", slug: "jre", image_url: "https://cdn.example.com/jre.jpg" } },
        { ...trending[0], nominee_profile_id: "n3", podcast: { id: "p2", name: "Acquired", slug: "acquired", image_url: null } },
      ],
    });
    const { result } = renderHook(() => useSearchEmptyState(true));
    await waitFor(() => expect(result.current.nominations).toHaveLength(2));
    await waitFor(() => expect(result.current.podcasts).toHaveLength(1));
    expect(result.current.nominations[0].badgeImage).toContain("jre.jpg");
    expect(result.current.nominations[1].badgeImage).toBeNull();
    expect(result.current.speakers.every((t) => !t.badgeImage)).toBe(true);
    expect(result.current.podcasts.every((t) => !t.badgeImage)).toBe(true);
  });

  it("loads once per page load, however often the overlay reopens", async () => {
    const first = renderHook(() => useSearchEmptyState(true));
    await waitFor(() => expect(first.result.current.podcasts).toHaveLength(1));
    first.unmount();
    const again = renderHook(() => useSearchEmptyState(true));
    await waitFor(() => expect(again.result.current.podcasts).toHaveLength(1));
    expect(calls()).toEqual([1, 1, 1]);
  });

  it("returns empty rows when the actions fail, and asks again on the next open", async () => {
    rowsFail();
    const { result, unmount } = renderHook(() => useSearchEmptyState(true));
    await waitFor(() => expect(calls()).toEqual([1, 1, 1]));
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current).toEqual({ nominations: [], speakers: [], podcasts: [] });
    unmount();
    renderHook(() => useSearchEmptyState(true));
    await waitFor(() => expect(calls()).toEqual([2, 2, 2]));
  });
});

describe("SearchOverlay empty state", () => {
  it("shows the rows above recent searches, and a tile opens its page", async () => {
    const onClose = jest.fn();
    render(<SearchOverlay isOpen onClose={onClose} />);
    expect(await screen.findByText("Trending nominations")).toBeInTheDocument();
    expect(await screen.findByText("Hot speakers")).toBeInTheDocument();
    expect(await screen.findByText("Rising podcasts")).toBeInTheDocument();
    const rowThenRecent = screen.getByText("Rising podcasts").compareDocumentPosition(screen.getByText("Recent Searches"));
    expect(rowThenRecent & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const tile = screen.getByTitle("Sam Altman on JRE");
    expect(tile).toHaveAttribute("href", "/podcasts/jre/guests/sam-altman-x");
    fireEvent.click(tile);
    expect(onClose).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/podcasts/jre/guests/sam-altman-x");
  });

  it("keeps the tiles out of the arrow-key index", async () => {
    render(<SearchOverlay isOpen onClose={jest.fn()} />);
    await screen.findByText("Rising podcasts");
    // First ArrowDown lands on the first quick action (no recent searches), not a tile. That row is
    // the flow's link ("Vote for a guest"): Enter clicks it, so the key and a tap navigate alike.
    const clicked: (string | null)[] = [];
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.getAttribute("href"));
    });
    fireEvent.keyDown(window, { key: "ArrowDown" });
    fireEvent.keyDown(window, { key: "Enter" });
    click.mockRestore();
    expect(clicked).toHaveLength(1);
    expect(clicked[0]).toMatch(/^\/nominate\?back=%2Fexplore/);
    expect(push).not.toHaveBeenCalled();
  });

  it("hides every row when the actions fail", async () => {
    rowsFail();
    render(<SearchOverlay isOpen onClose={jest.fn()} />);
    await waitFor(() => expect(calls()).toEqual([1, 1, 1]));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("Trending nominations")).toBeNull();
    expect(screen.queryByText("Hot speakers")).toBeNull();
    expect(screen.queryByText("Rising podcasts")).toBeNull();
    expect(screen.getByText("Recent Searches")).toBeInTheDocument();
  });
});
