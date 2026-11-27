import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { isNominateFlowOpen, retainOpenFlow } from "../flowOpen";
import { useChromeAuthSignal } from "@/hooks/useChromeAuthSignal";
import { PendingFlowResume, openConfigForRecord } from "../PendingFlowResume";
import {
  clearPendingFlow,
  peekPendingFlow,
  savePendingFlow,
  type PendingFlowRecord,
} from "@/prototypes/nominate/components/pendingFlow";
import type { LiveShow, LiveSpeaker } from "@/prototypes/nominate/components/liveData";

let auth = { userSignedIn: false, isLoaded: true };
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => auth,
}));

let routerAsPath = "/";
jest.mock("next/router", () => ({
  useRouter: () => ({ asPath: routerAsPath }),
}));

/* The modal itself is out of scope: record what it was opened with, and let
 * a test close it the way a fan would (the "x" / Skip for now / etc). */
jest.mock("@/components/nominate/NominateModalLazy", () => ({
  NominateModal: ({
    config,
    entry,
    onClose,
  }: {
    config: { intent: string; initialSpeaker?: { slug?: string }; initialPodcast?: { slug?: string } };
    entry?: { kind: string };
    onClose: () => void;
  }) => (
    <div
      data-testid="resumed"
      data-intent={config.intent}
      data-entry={entry?.kind}
      data-speaker={config.initialSpeaker?.slug ?? ""}
      data-show={config.initialPodcast?.slug ?? ""}
    >
      <button data-testid="close-resumed" onClick={onClose} />
    </div>
  ),
}));

const speaker: LiveSpeaker = {
  key: "elon-musk-b8f012",
  slug: "elon-musk-b8f012",
  profileId: "p1",
  handle: "elonmusk",
  name: "Elon Musk",
  shortName: "Elon",
  imageUrl: "/face.jpg",
  openCount: null,
  totalVotes: null,
  domains: [],
};
const show = {
  key: "relentless",
  slug: "relentless",
  id: "show-1",
  name: "Relentless",
  imageUrl: "/art.jpg",
  totals: null,
  domains: [],
} as unknown as LiveShow;

/** Every test starts with no flow open and no saved record. */
let releases: Array<() => void> = [];
beforeEach(() => {
  auth = { userSignedIn: false, isLoaded: true };
  routerAsPath = "/";
  window.history.pushState({}, "", "/");
  clearPendingFlow();
});
afterEach(() => {
  releases.forEach((release) => release());
  releases = [];
});
const holdFlowOpen = () => {
  let release!: () => void;
  act(() => {
    release = retainOpenFlow();
  });
  releases.push(release);
  return release;
};

describe("flowOpen", () => {
  it("counts overlapping flows and releases each once", () => {
    expect(isNominateFlowOpen()).toBe(false);
    const a = retainOpenFlow();
    const b = retainOpenFlow();
    a();
    a(); // idempotent
    expect(isNominateFlowOpen()).toBe(true);
    b();
    expect(isNominateFlowOpen()).toBe(false);
  });
});

describe("useChromeAuthSignal", () => {
  it("follows sign-in when no flow is open", () => {
    const { result, rerender } = renderHook(() => useChromeAuthSignal(false));
    expect(result.current).toBe(false);
    auth = { userSignedIn: true, isLoaded: true };
    rerender();
    expect(result.current).toBe(true);
  });

  it("holds the signed-out chrome while a flow is open, and applies sign-in when it closes", () => {
    const { result, rerender } = renderHook(() => useChromeAuthSignal(false));
    const release = holdFlowOpen();
    auth = { userSignedIn: true, isLoaded: true };
    rerender();
    // Email sign-in inside the flow: the page it lives on must not swap yet.
    expect(result.current).toBe(false);
    act(() => release());
    expect(result.current).toBe(true);
  });

  it("starts from the cookie signal before auth has loaded", () => {
    auth = { userSignedIn: false, isLoaded: false };
    const { result } = renderHook(() => useChromeAuthSignal(true));
    expect(result.current).toBe(true);
  });
});

describe("PendingFlowResume (X / Google return)", () => {
  it("reopens a saved full-journey flow on the page it was saved from", () => {
    savePendingFlow(speaker, show, "long overdue", "nominate");
    auth = { userSignedIn: true, isLoaded: true };
    render(<PendingFlowResume />);
    const resumed = screen.getByTestId("resumed");
    expect(resumed.dataset.entry).toBe("nominate");
    expect(resumed.dataset.intent).toBe("start-campaign");
    // It opens the flow; the flow's own restore consumes the record.
    expect(peekPendingFlow()?.comment).toBe("long overdue");
  });

  it("reopens a card's vote locked on its own pair", () => {
    savePendingFlow(speaker, show, "", "quick");
    auth = { userSignedIn: true, isLoaded: true };
    render(<PendingFlowResume />);
    const resumed = screen.getByTestId("resumed");
    expect(resumed.dataset.entry).toBe("quick");
    expect(resumed.dataset.intent).toBe("quick-vote");
    expect(resumed.dataset.speaker).toBe("elon-musk-b8f012");
    expect(resumed.dataset.show).toBe("relentless");
  });

  it("waits for sign-in, then reopens", () => {
    savePendingFlow(speaker, show, "", "nominate");
    const { rerender } = render(<PendingFlowResume />);
    expect(screen.queryByTestId("resumed")).toBeNull();
    auth = { userSignedIn: true, isLoaded: true };
    rerender(<PendingFlowResume />);
    expect(screen.getByTestId("resumed")).toBeInTheDocument();
  });

  it("leaves a record from another page alone", () => {
    savePendingFlow(speaker, show, "", "nominate");
    const stored = JSON.parse(localStorage.getItem("dlogos_pending_nominate_flow") as string);
    localStorage.setItem("dlogos_pending_nominate_flow", JSON.stringify({ ...stored, path: "/explore" }));
    auth = { userSignedIn: true, isLoaded: true };
    render(<PendingFlowResume />);
    expect(screen.queryByTestId("resumed")).toBeNull();
  });

  it("stands down when the fan's own flow is still open (email signs in in place)", () => {
    savePendingFlow(speaker, show, "", "nominate");
    holdFlowOpen();
    auth = { userSignedIn: true, isLoaded: true };
    render(<PendingFlowResume />);
    expect(screen.queryByTestId("resumed")).toBeNull();
  });

  it("does nothing with no saved flow", () => {
    auth = { userSignedIn: true, isLoaded: true };
    render(<PendingFlowResume />);
    expect(screen.queryByTestId("resumed")).toBeNull();
  });

  it("does not open on the OAuth callback page itself, then opens once the route returns to the saved page", () => {
    // The record is saved on "/" (window.location.pathname at save time,
    // before the OAuth redirect away). Then Google sends us to the callback
    // URL, and sign-in flips true while we are still sitting there (mirrors
    // the real redirect sequence: the callback mounts this same layout and
    // fires auth state before it replaces the route).
    savePendingFlow(speaker, show, "", "quick");
    window.history.pushState({}, "", "/auth/signin-with-google-callback");
    routerAsPath = "/auth/signin-with-google-callback";
    auth = { userSignedIn: true, isLoaded: true };
    const { rerender } = render(<PendingFlowResume />);
    expect(screen.queryByTestId("resumed")).toBeNull();

    // router.replace("/") lands: a client-side route change, same document.
    window.history.pushState({}, "", "/");
    routerAsPath = "/";
    rerender(<PendingFlowResume />);
    expect(screen.getByTestId("resumed")).toBeInTheDocument();
  });

  it("does not reopen the same record after routing away from the saved page and back", () => {
    savePendingFlow(speaker, show, "", "quick");
    auth = { userSignedIn: true, isLoaded: true };
    const { rerender } = render(<PendingFlowResume />);
    expect(screen.getByTestId("resumed")).toBeInTheDocument();

    // The fan closes the modal without voting (the record is only cleared on
    // commit, so it is still sitting in storage).
    fireEvent.click(screen.getByTestId("close-resumed"));
    expect(screen.queryByTestId("resumed")).toBeNull();

    // Then navigates off "/" and back to it.
    window.history.pushState({}, "", "/explore");
    routerAsPath = "/explore";
    rerender(<PendingFlowResume />);

    window.history.pushState({}, "", "/");
    routerAsPath = "/";
    rerender(<PendingFlowResume />);
    // The same record must not pop the modal back open a second time.
    expect(screen.queryByTestId("resumed")).toBeNull();
  });

  it("does not open a record saved for a different page when routing there", () => {
    savePendingFlow(speaker, show, "", "nominate");
    const stored = JSON.parse(localStorage.getItem("dlogos_pending_nominate_flow") as string);
    localStorage.setItem("dlogos_pending_nominate_flow", JSON.stringify({ ...stored, path: "/" }));
    auth = { userSignedIn: true, isLoaded: true };
    window.history.pushState({}, "", "/explore");
    routerAsPath = "/explore";
    render(<PendingFlowResume />);
    expect(screen.queryByTestId("resumed")).toBeNull();
  });
});

describe("openConfigForRecord", () => {
  it("seeds a quick record with keys the flow's pair match accepts", () => {
    savePendingFlow(speaker, show, "", "quick");
    const record = peekPendingFlow() as PendingFlowRecord;
    const config = openConfigForRecord(record);
    expect(config.initialSpeaker?.slug).toBe(record.speaker.key);
    expect(config.initialPodcast?.slug).toBe(record.show.slug);
    expect(config.context).toBe("show-1:elon-musk-b8f012");
  });
});
