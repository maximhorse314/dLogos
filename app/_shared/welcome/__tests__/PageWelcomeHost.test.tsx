import React from "react";
import { act, render, screen } from "@testing-library/react";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureEvent } from "@/utils/analytics";
import { PAGE_WELCOME_SEEN_KEY } from "@/lib/welcome/pageWelcomeLogic";
import { WELCOME_VARIANT_KEY } from "@/lib/welcome/welcomeLogic";
import { PageWelcomeHost, type PageWelcomeHostProps } from "../PageWelcomeHost";

jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/lib/nominate/pendingFlow", () => ({ peekPendingFlow: () => null }));
// Admin is asked client-side (the page's HTML is the same for everyone).
const adminState = { isAdmin: false };
jest.mock("@/hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: adminState.isAdmin, isRealAdmin: adminState.isAdmin, isLoaded: true }) }));
// The modal's code loads on demand; here it is a marker carrying what the host hands it.
jest.mock("next/dynamic", () => () => {
  const Modal = (props: {
    open: boolean;
    variant: string;
    model: { sub: string };
    handlers: Record<string, () => void>;
    nominateHref?: string;
    voteHref?: string;
  }) => (
    <div data-testid="welcome" data-open={String(props.open)} data-variant={props.variant} data-sub={props.model.sub}>
      <button type="button" onClick={props.handlers.share}>
        share
      </button>
      <a href={props.nominateHref ?? props.voteHref}>go</a>
    </div>
  );
  return Modal;
});

const capture = captureEvent as jest.Mock;
const SETTLE_MS = 900;

const podcast: PageWelcomeHostProps = {
  kind: "podcast",
  podcastId: "pod-1",
  podcastName: "The Show",
  podcastImageUrl: null,
  isInvolved: false,
  voteCount: 1234,
  guestCount: 40,
  askedCount: 3,
  askAvailable: true,
  boardAvailable: true,
  activities: [],
  nominateHref: "/nominate?entry=nominate&podcast=the-show",
  shareAttrs: { "data-dialog": "share" },
};

function settle() {
  act(() => {
    jest.advanceTimersByTime(SETTLE_MS + 10);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  window.history.replaceState(null, "", "/podcasts/the-show");
  window.localStorage.clear();
  window.sessionStorage.clear();
  capture.mockClear();
  document.body.innerHTML = "";
});
afterEach(() => jest.useRealTimers());

describe("PageWelcomeHost", () => {
  it("opens once the page has settled on the first page of its kind, and remembers the kind", () => {
    render(<PageWelcomeHost {...podcast} />);
    expect(screen.queryByTestId("welcome")).toBeNull();
    settle();
    expect(screen.getByTestId("welcome")).toHaveAttribute("data-open", "true");
    expect(window.localStorage.getItem(PAGE_WELCOME_SEEN_KEY.podcast)).not.toBeNull();
    expect(capture).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.nominations.welcomeView,
      expect.objectContaining({ page: "podcast", source: "first_visit", stage: "active", podcast_id: "pod-1", vote_count: 1234 }),
    );
  });

  it("waits for the page to finish loading, so it never competes with the page's own paint", () => {
    const readyState = jest.spyOn(document, "readyState", "get").mockReturnValue("interactive");
    render(<PageWelcomeHost {...podcast} />);
    settle();
    settle();
    expect(screen.queryByTestId("welcome")).toBeNull();
    readyState.mockReturnValue("complete");
    act(() => {
      window.dispatchEvent(new Event("load"));
    });
    settle();
    expect(screen.getByTestId("welcome")).toHaveAttribute("data-open", "true");
    readyState.mockRestore();
  });

  it("stays closed on the next page of the same kind", () => {
    window.localStorage.setItem(PAGE_WELCOME_SEEN_KEY.podcast, "1");
    render(<PageWelcomeHost {...podcast} />);
    settle();
    expect(screen.queryByTestId("welcome")).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("treats a speaker page as its own kind", () => {
    window.localStorage.setItem(PAGE_WELCOME_SEEN_KEY.podcast, "1");
    render(
      <PageWelcomeHost
        kind="speaker"
        profileId="prof-9"
        speakerName="Ada Lovelace"
        speakerFirstName="Ada"
        speakerImageUrl={null}
        isInvolved={false}
        voteCount={3}
        showCount={2}
        fanCount={3}
        askAvailable={false}
        boardAvailable
        activities={[]}
        voteHref="/nominate?entry=nominate&guest=ada"
        shareAttrs={{ "data-dialog": "share" }}
      />,
    );
    settle();
    expect(screen.getByTestId("welcome")).toHaveAttribute("data-open", "true");
    expect(capture).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.nominations.welcomeView,
      expect.objectContaining({ page: "speaker", stage: "early", profile_id: "prof-9" }),
    );
  });

  it("stays closed for an admin or someone who follows the page", () => {
    adminState.isAdmin = true;
    const admin = render(<PageWelcomeHost {...podcast} />);
    settle();
    expect(screen.queryByTestId("welcome")).toBeNull();
    admin.unmount();
    adminState.isAdmin = false;
    render(<PageWelcomeHost {...podcast} isInvolved />);
    settle();
    expect(screen.queryByTestId("welcome")).toBeNull();
  });

  it("stays closed for a visitor already clicking or typing on the page", () => {
    render(<PageWelcomeHost {...podcast} />);
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    settle();
    expect(screen.queryByTestId("welcome")).toBeNull();
  });

  it("never opens over another dialog", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    render(<PageWelcomeHost {...podcast} />);
    settle();
    expect(screen.queryByTestId("welcome")).toBeNull();
  });

  it("opens for review with ?welcome=2 even when seen, without touching the visitor's own draw", () => {
    window.history.replaceState(null, "", "/podcasts/the-show?welcome=2");
    window.localStorage.setItem(PAGE_WELCOME_SEEN_KEY.podcast, "1");
    render(<PageWelcomeHost {...podcast} />);
    settle();
    expect(screen.getByTestId("welcome")).toHaveAttribute("data-variant", "mascot");
    expect(window.localStorage.getItem(WELCOME_VARIANT_KEY)).toBeNull();
  });

  it("never states a count the page could not read as zero", () => {
    render(<PageWelcomeHost {...podcast} voteCount={null} guestCount={null} />);
    settle();
    expect(screen.getByTestId("welcome")).toHaveAttribute("data-sub", "Vote for a guest, or nominate someone new.");
  });

  it("runs the page's own paths: the share dialog's click host and the nominate flow", () => {
    const onShare = jest.fn();
    document.addEventListener("click", (e) => {
      if ((e.target as Element).closest?.("[data-dialog=share]")) onShare();
    });
    render(<PageWelcomeHost {...podcast} />);
    settle();
    act(() => {
      screen.getByRole("button", { name: "share" }).click();
    });
    expect(onShare).toHaveBeenCalledTimes(1);
    // The nominate act is the page's own link into the flow.
    expect(screen.getByRole("link", { name: "go" })).toHaveAttribute("href", podcast.kind === "podcast" ? podcast.nominateHref : "");
  });
});
