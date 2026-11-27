import { act, renderHook } from "@testing-library/react";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureEvent } from "@/utils/analytics";
import { usePageWelcome, WELCOME_SETTLE_MS, type UsePageWelcomeOptions } from "../usePageWelcome";
import { PAGE_WELCOME_SEEN_KEY } from "../pageWelcomeLogic";
import { WELCOME_VARIANT_KEY } from "../welcomeLogic";

jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));

let mockQuery: Record<string, string> = {};
jest.mock("next/router", () => ({
  useRouter: () => ({ isReady: true, query: mockQuery, pathname: "/podcasts/[slug]", asPath: "/podcasts/jre" }),
}));

jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ isLoaded: true, userSignedIn: false, userInfo: null }),
}));

jest.mock("@/prototypes/nominate/components/pendingFlow", () => ({ peekPendingFlow: () => null }));
jest.mock("@/components/nominate/flowOpen", () => ({ isNominateFlowOpen: () => false }));

const capture = captureEvent as jest.Mock;

const base: UsePageWelcomeOptions = {
  kind: "podcast",
  ready: true,
  isAdmin: false,
  isInvolved: false,
  voteCount: 1234,
  podcastId: "pod-1",
};

function settle() {
  act(() => {
    jest.advanceTimersByTime(WELCOME_SETTLE_MS + 10);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  mockQuery = {};
  window.localStorage.clear();
  window.sessionStorage.clear();
  capture.mockClear();
  document.body.innerHTML = "";
});
afterEach(() => jest.useRealTimers());

describe("usePageWelcome", () => {
  it("opens once the page has settled on the first page of its kind, and remembers the kind", () => {
    const { result } = renderHook(() => usePageWelcome(base));
    expect(result.current.open).toBe(false);
    settle();
    expect(result.current.open).toBe(true);
    expect(result.current.source).toBe("first_visit");
    expect(window.localStorage.getItem(PAGE_WELCOME_SEEN_KEY.podcast)).not.toBeNull();
    expect(capture).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.nominations.welcomeView,
      expect.objectContaining({ page: "podcast", source: "first_visit", stage: "active", podcast_id: "pod-1", vote_count: 1234 }),
    );
  });

  it("stays closed on the next page of the same kind", () => {
    window.localStorage.setItem(PAGE_WELCOME_SEEN_KEY.podcast, "1");
    const { result } = renderHook(() => usePageWelcome(base));
    settle();
    expect(result.current.open).toBe(false);
    expect(capture).not.toHaveBeenCalled();
  });

  it("treats a speaker page as its own kind", () => {
    window.localStorage.setItem(PAGE_WELCOME_SEEN_KEY.podcast, "1");
    const { result } = renderHook(() =>
      usePageWelcome({ ...base, kind: "speaker", podcastId: undefined, profileId: "prof-9", voteCount: 3 }),
    );
    settle();
    expect(result.current.open).toBe(true);
    expect(capture).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.nominations.welcomeView,
      expect.objectContaining({ page: "speaker", stage: "early", profile_id: "prof-9" }),
    );
  });

  it("waits until the page knows whether the visitor follows it", () => {
    const { result, rerender } = renderHook((props: UsePageWelcomeOptions) => usePageWelcome(props), {
      initialProps: { ...base, ready: false },
    });
    act(() => {
      jest.advanceTimersByTime(WELCOME_SETTLE_MS * 3);
    });
    expect(result.current.open).toBe(false);
    rerender({ ...base, ready: true });
    settle();
    expect(result.current.open).toBe(true);
  });

  it("stays closed for an admin or someone who follows the page", () => {
    const admin = renderHook(() => usePageWelcome({ ...base, isAdmin: true }));
    settle();
    expect(admin.result.current.open).toBe(false);
    const follower = renderHook(() => usePageWelcome({ ...base, isInvolved: true }));
    settle();
    expect(follower.result.current.open).toBe(false);
  });

  it("reads the follow state at the moment it decides, not when the page first rendered", () => {
    const { result, rerender } = renderHook((props: UsePageWelcomeOptions) => usePageWelcome(props), {
      initialProps: base,
    });
    rerender({ ...base, isInvolved: true });
    settle();
    expect(result.current.open).toBe(false);
  });

  it("stays closed for a visitor already clicking or typing on the page", () => {
    const { result } = renderHook(() => usePageWelcome(base));
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    settle();
    expect(result.current.open).toBe(false);
  });

  it("never opens over another dialog", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    const { result } = renderHook(() => usePageWelcome(base));
    settle();
    expect(result.current.open).toBe(false);
  });

  it("opens for review with ?welcome=2 even when seen, without touching the visitor's own draw", () => {
    mockQuery = { welcome: "2" };
    window.localStorage.setItem(PAGE_WELCOME_SEEN_KEY.podcast, "1");
    const { result } = renderHook(() => usePageWelcome(base));
    settle();
    expect(result.current.open).toBe(true);
    expect(result.current.source).toBe("forced");
    expect(result.current.variant).toBe("mascot");
    expect(window.localStorage.getItem(WELCOME_VARIANT_KEY)).toBeNull();
  });

  it("keeps a visitor on the design they drew on a nomination", () => {
    window.localStorage.setItem(WELCOME_VARIANT_KEY, "mascot");
    const { result } = renderHook(() => usePageWelcome(base));
    settle();
    expect(result.current.variant).toBe("mascot");
  });
});
