import { render, screen, act } from "@testing-library/react";
import { PledgeRegistering } from "../PledgeSteps";
import { PLEDGE_REGISTERING_LINES, PLEDGE_TAKEOVER_COPY } from "../pledgeLogic";
import type { Show, Speaker } from "../data";

/**
 * THE WAITING MOMENT (A1, 2026-08-19 founder round).
 *
 * The founder's QA of the direct-pledge path named the gap after the email code
 * as the moment that feels broken: two sequential server calls (the vote write,
 * then the prepare that mints the SetupIntent and the consent sentence) behind
 * one grey line of text.
 *
 * What these tests pin is the property that makes the panel honest rather than
 * decorative: THE PANEL IS NOT A TIMER. Its callers mount it from the in-flight
 * flag of the work itself, and the only timer inside it moves the LINE — which
 * is why the line stops at the last sentence rather than cycling, and why the
 * component holds nothing open on its own.
 */

const speaker: Speaker = {
  key: "demis-hassabis",
  name: "Demis Hassabis",
  shortName: "Demis",
  handle: "demishassabis",
  slug: "demis-hassabis",
  profileId: "00000000-0000-4000-8000-0000000000aa",
  imageUrl: "",
  role: "",
  followers: 0,
} as unknown as Speaker;

const show: Show = {
  key: "dwarkesh",
  slug: "dwarkesh",
  id: "00000000-0000-4000-8000-000000000001",
  name: "Dwarkesh Podcast",
  imageUrl: "",
  totals: { nominations: 10, votes: 200 },
  domains: [],
} as unknown as Show;

/*
 * `jest.setup.js` already installs a matchMedia mock, WRITABLE but not
 * configurable, so this reassigns rather than redefining (defineProperty throws
 * "Cannot redefine property" against it).
 */
function matchMedia(reduced: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduced,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
}

describe("the pledge waiting panel", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    matchMedia(false);
  });
  afterEach(() => {
    // Still mounted here (RTL unmounts after this hook), so the line timer's update is an act.
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
  });

  it("opens on the first mechanism line", () => {
    render(<PledgeRegistering speaker={speaker} show={show} />);
    expect(screen.getByTestId("pledge-registering")).toBeInTheDocument();
    expect(screen.getByText(PLEDGE_REGISTERING_LINES[0])).toBeInTheDocument();
  });

  it("advances through the mechanism as the wait continues", () => {
    render(<PledgeRegistering speaker={speaker} show={show} />);
    act(() => {
      jest.advanceTimersByTime(2_300);
    });
    expect(screen.getByText(PLEDGE_REGISTERING_LINES[1])).toBeInTheDocument();
  });

  /*
   * IT STOPS, IT DOES NOT LOOP. Returning to "Registering your pledge with
   * Stripe" after thirty seconds would describe work that finished long ago —
   * the panel would be narrating rather than reporting.
   */
  it("settles on the last line instead of cycling back", () => {
    render(<PledgeRegistering speaker={speaker} show={show} />);
    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    const last = PLEDGE_REGISTERING_LINES[PLEDGE_REGISTERING_LINES.length - 1];
    expect(screen.getByText(last)).toBeInTheDocument();
    expect(screen.queryByText(PLEDGE_REGISTERING_LINES[0])).not.toBeInTheDocument();
  });

  /*
   * THE LOAD-BEARING ONE. Nothing in this component can end the wait: its
   * callers unmount it when the server answers. A panel that dismissed itself on
   * a timer would clear while the prepare was still running and drop the fan on
   * an empty card.
   */
  it("never dismisses itself, however long the server takes", () => {
    render(<PledgeRegistering speaker={speaker} show={show} />);
    act(() => {
      jest.advanceTimersByTime(120_000);
    });
    expect(screen.getByTestId("pledge-registering")).toBeInTheDocument();
  });

  it("announces once, and keeps the rotating line out of the live region", () => {
    render(<PledgeRegistering speaker={speaker} show={show} />);
    const live = screen.getByRole("status");
    expect(live).toHaveTextContent(PLEDGE_TAKEOVER_COPY.registeringAnnouncement);
    expect(screen.getByText(PLEDGE_REGISTERING_LINES[0])).toHaveAttribute("aria-hidden", "true");
  });

  /* Reduced motion gets the panel, and holds the first line rather than rotating. */
  it("holds one line under reduced motion", () => {
    matchMedia(true);
    render(<PledgeRegistering speaker={speaker} show={show} />);
    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(screen.getByText(PLEDGE_REGISTERING_LINES[0])).toBeInTheDocument();
  });
});
