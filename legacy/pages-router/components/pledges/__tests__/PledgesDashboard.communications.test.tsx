/**
 * D10's testable half: "readable from the dashboard even if email never sends."
 *
 * The label vocabulary is the thing under test, not the layout. `accepted` reads
 * as "Sent to your email" and never as "Delivered" (R3): no bounce or complaint
 * webhook exists in this repo, so delivery is not knowable, and a money receipt
 * is the worst possible place to claim knowledge we do not have.
 *
 * Also covers the blank-box defect found by P2's production-build pass: the
 * "Active and recent pledges" box rendered NOTHING when the list was empty, which
 * signed out is the whole page.
 */
const routerState: { query: Record<string, string | string[]> } = { query: {} };
jest.mock("next/router", () => ({
  useRouter: () => ({ query: routerState.query, replace: jest.fn(), push: jest.fn() }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/components/nominate/useNominateFlow", () => ({
  useNominateFlow: () => ({ open: jest.fn(), close: jest.fn(), modal: null }),
}));

const hookState: {
  pledges: Array<Record<string, unknown>>;
  cancelLaterCharge: jest.Mock;
  isLoading: boolean;
} = { pledges: [], cancelLaterCharge: jest.fn(), isLoading: false };

const authState: { userSignedIn: boolean; isLoaded: boolean } = {
  userSignedIn: true,
  isLoaded: true,
};

const commsState: {
  communications: Array<Record<string, unknown>>;
  isLoading: boolean;
  hasLoaded: boolean;
  error?: unknown;
} = { communications: [], isLoading: false, hasLoaded: true, error: undefined };

jest.mock("@/hooks/usePledges", () => ({
  /**
   * The beneficiary mark reads the verified-organization directory for a logo (P5-R11), so the
   * double has to answer for it. An empty directory is the honest default here: none of these
   * fixtures name an organization the directory would know, and the ring falls back to initials.
   */
  useVerifiedOrganizations: () => ({ organizations: [] }),
  useUserPledges: () => hookState,
  useUserPledgeDetail: (pledgeId: string | null) => ({
    pledge: hookState.pledges.find((row) => row.id === pledgeId) ?? null,
    transactions: [],
    events: [],
    isLoading: false,
  }),
}));

jest.mock("@/hooks/useAuthState", () => ({ useAuthState: () => authState }));

jest.mock("@/components/pledges/usePledgeCommunications", () => ({
  usePledgeCommunications: (pledgeId: string | null) =>
    pledgeId ? commsState : { communications: [], isLoading: false, hasLoaded: false },
}));

import { render, screen, fireEvent } from "@testing-library/react";
import { PledgesDashboard } from "@/components/pledges/PledgesDashboard";
import {
  PLEDGE_DEEP_LINK_PARAM,
  pledgeDeepLinkHref,
} from "@/components/pledges/deepLink";

const pledge = (overrides: Record<string, unknown> = {}) => ({
  id: "44444444-4444-4444-8444-444444444444",
  podcast_id: "22222222-2222-4222-8222-222222222222",
  podcast_name: "The Test Show",
  podcast_slug: "the-test-show",
  guest_name: "Test Guest",
  guest_x_handle: "@testguest",
  total_amount_cents: 2500,
  send_now_amount_cents: 0,
  send_later_amount_cents: 2500,
  fee_cents: 125,
  earmark_cents: 2375,
  currency: "usd",
  recipient_organization_name: "Test Beneficiary",
  status: "confirmed",
  conditional_status: "active",
  expires_at: "2026-11-09T00:00:00.000Z",
  created_at: "2026-08-11T00:00:00.000Z",
  is_public: true,
  ...overrides,
});

const comm = (overrides: Record<string, unknown> = {}) => ({
  id: "c1",
  kind: "pledge_affirmed",
  subject: "Your pledge is recorded",
  status: "accepted",
  attempts: 1,
  created_at: "2026-08-12T00:00:00.000Z",
  accepted_at: "2026-08-12T00:00:05.000Z",
  suppression_reason: null,
  ...overrides,
});

/**
 * The email list only mounts once the dialog is open.
 *
 * The affordance is named CONFIRMATION for these fixtures and RECEIPT once a pledge has charged
 * (P5-R11): "receipt" is a record of money that moved, and every pledge here is uncharged. The
 * dialog's contents are the same artifact either way, which is why this helper matches both.
 */
const openReceipt = async () => {
  fireEvent.click(await screen.findByRole("button", { name: /confirmation|receipt/i }));
  return screen.findByTestId("pledge-communications");
};

beforeEach(() => {
  jest.clearAllMocks();
  routerState.query = {};
  hookState.pledges = [pledge()];
  hookState.isLoading = false;
  authState.userSignedIn = true;
  authState.isLoaded = true;
  commsState.communications = [comm()];
  commsState.isLoading = false;
  commsState.hasLoaded = true;
  commsState.error = undefined;
});

describe("PledgesDashboard — the receipt list is honest about delivery", () => {
  it("renders an accepted row as sent to your email", async () => {
    render(<PledgesDashboard />);
    await openReceipt();

    expect(screen.getByText("Your pledge is recorded")).toBeInTheDocument();
    expect(screen.getByText("Sent to your email")).toBeInTheDocument();
  });

  it("never uses the word Delivered", async () => {
    render(<PledgesDashboard />);
    const list = await openReceipt();

    // R3: `accepted` means Resend accepted the API call. Nothing in this repo
    // observes a bounce, so delivery is not a claim we can make.
    expect(list.textContent).not.toMatch(/delivered/i);
  });

  it("states that acceptance is not confirmation of arrival", async () => {
    render(<PledgesDashboard />);
    const list = await openReceipt();

    expect(list.textContent).toMatch(/cannot confirm it reached your inbox/i);
  });
});

describe("PledgesDashboard — a receipt that did not go out is still shown", () => {
  it("shows a suppressed row with the reason it was held back", async () => {
    commsState.communications = [
      comm({ status: "suppressed", accepted_at: null, suppression_reason: "no email on file" }),
    ];
    render(<PledgesDashboard />);
    await openReceipt();

    expect(screen.getByText("Not sent")).toBeInTheDocument();
    expect(screen.getByText(/held back: no email on file/i)).toBeInTheDocument();
  });

  it("explains a suppressed row even with no stored reason", async () => {
    commsState.communications = [
      comm({ status: "suppressed", accepted_at: null, suppression_reason: null }),
    ];
    render(<PledgesDashboard />);
    await openReceipt();

    expect(screen.getByText(/no usable email address/i)).toBeInTheDocument();
  });

  it("shows a terminally failed row with its attempt count and a way to reach us", async () => {
    commsState.communications = [comm({ status: "failed", accepted_at: null, attempts: 6 })];
    render(<PledgesDashboard />);
    await openReceipt();

    // The row staying readable IS the durability promise. A fan with a dead
    // address learns it here, which is the only place they can.
    expect(screen.getByText("Not sent")).toBeInTheDocument();
    expect(screen.getByText(/tried 6 times/i)).toBeInTheDocument();
    expect(screen.getByText(/team@dlogos\.xyz/)).toBeInTheDocument();
  });

  it("renders a queued row as queued rather than as sent", async () => {
    commsState.communications = [comm({ status: "pending", accepted_at: null, attempts: 0 })];
    render(<PledgesDashboard />);
    await openReceipt();

    expect(screen.getByText("Queued")).toBeInTheDocument();
    expect(screen.queryByText("Sent to your email")).toBeNull();
  });

  it("reports an unrecognized status verbatim rather than mapping it to a friendly word", async () => {
    // The set is CHECK-constrained in the database, so this means the two have
    // drifted. Inventing a label would hide that.
    commsState.communications = [comm({ status: "quarantined", accepted_at: null })];
    render(<PledgesDashboard />);
    await openReceipt();

    expect(screen.getByText("quarantined")).toBeInTheDocument();
  });
});

describe("PledgesDashboard — a receipt list that could not load", () => {
  it("does not report a failed fetch as no emails sent", async () => {
    commsState.communications = [];
    commsState.error = new Error("boom");
    render(<PledgesDashboard />);
    await openReceipt();

    expect(screen.getByText(/could not load your receipts/i)).toBeInTheDocument();
    expect(screen.queryByText(/no emails have been queued/i)).toBeNull();
  });

  it("says none only when it actually read none", async () => {
    commsState.communications = [];
    commsState.hasLoaded = true;
    render(<PledgesDashboard />);
    await openReceipt();

    expect(screen.getByText(/no emails have been queued/i)).toBeInTheDocument();
  });
});

/**
 * The list box rendered an empty bordered card with no text at all. Signed out,
 * that blank box was the entire page.
 */
describe("PledgesDashboard — the list box always says something", () => {
  it("invites a signed-out visitor to sign in", async () => {
    hookState.pledges = [];
    authState.userSignedIn = false;
    render(<PledgesDashboard />);

    expect(await screen.findByTestId("pledge-list-empty")).toHaveTextContent(
      "Sign in to see the pledges you have made."
    );
  });

  it("does not tell a signed-out visitor they have no pledges", async () => {
    hookState.pledges = [];
    authState.userSignedIn = false;
    render(<PledgesDashboard />);

    // Three different instructions, one true at a time. Collapsing them is how a
    // dashboard tells a stranger their (unread) account is empty.
    expect((await screen.findByTestId("pledge-list-empty")).textContent).not.toMatch(
      /have not pledged/i
    );
  });

  it("states the empty case for a signed-in fan with no pledges", async () => {
    hookState.pledges = [];
    authState.userSignedIn = true;
    render(<PledgesDashboard />);

    expect(await screen.findByTestId("pledge-list-empty")).toHaveTextContent(
      "You have not pledged to a nomination yet. Pledges you make will appear here."
    );
  });

  it("makes no claim while the pledges are still loading", async () => {
    hookState.pledges = [];
    hookState.isLoading = true;
    render(<PledgesDashboard />);

    expect(await screen.findByTestId("pledge-list-empty")).toHaveTextContent(
      "Loading your pledges."
    );
  });

  it("makes no claim before the auth state has resolved", async () => {
    hookState.pledges = [];
    authState.isLoaded = false;
    authState.userSignedIn = false;
    render(<PledgesDashboard />);

    // useAuthState starts at {signedIn: false, isLoaded: false} and corrects in an
    // effect, so treating that first frame as signed-out would flash a sign-in
    // prompt at someone who is already signed in.
    expect(await screen.findByTestId("pledge-list-empty")).toHaveTextContent(
      "Checking your account."
    );
  });

  it("shows the pledges rather than an empty state when there are some", async () => {
    render(<PledgesDashboard />);

    expect(screen.queryByTestId("pledge-list-empty")).toBeNull();
    expect(screen.getAllByText("Test Guest").length).toBeGreaterThan(0);
  });

  it("carries no em dash and no exclamation mark in any empty state (d7)", async () => {
    for (const state of [
      { signedIn: false, loaded: true, loading: false },
      { signedIn: true, loaded: true, loading: false },
      { signedIn: true, loaded: true, loading: true },
      { signedIn: false, loaded: false, loading: false },
    ]) {
      hookState.pledges = [];
      hookState.isLoading = state.loading;
      authState.userSignedIn = state.signedIn;
      authState.isLoaded = state.loaded;
      const { unmount } = render(<PledgesDashboard />);
      const text = (await screen.findByTestId("pledge-list-empty")).textContent ?? "";
      expect(text).not.toContain("—");
      expect(text).not.toContain("!");
      unmount();
    }
  });
});

/**
 * The CONSUMER end of the deep link. `notificationCopy` builds
 * `/pledges?pledge=<id>`; nothing pinned that this page reads it, so a rename on
 * one end would have left a link that resolves and then silently opens the wrong
 * pledge. Both ends now import `PLEDGE_DEEP_LINK_PARAM` from
 * `components/pledges/deepLink.ts`, and these tests are what fail if that stops
 * being true.
 */
describe("PledgesDashboard — the ?pledge= deep link", () => {
  const OTHER_ID = "55555555-5555-4555-8555-555555555555";

  const twoPledges = () => [
    pledge(),
    pledge({ id: OTHER_ID, guest_name: "Second Guest", total_amount_cents: 5000 }),
  ];

  it("preselects the pledge named in the query rather than the first row", async () => {
    hookState.pledges = twoPledges();
    routerState.query = { [PLEDGE_DEEP_LINK_PARAM]: OTHER_ID };

    render(<PledgesDashboard />);

    // The detail panel renders off the selected id, so the second guest's name
    // appearing there is the assertion that the link was honoured.
    const panel = await screen.findByText("Recipient organization");
    expect(panel).toBeInTheDocument();
    expect(screen.getAllByText("Second Guest").length).toBeGreaterThan(1);
  });

  it("uses the same param name the notification builds", async () => {
    // Anchors the contract on the shared constant rather than on the literal
    // "pledge": a rename that misses one end fails here.
    hookState.pledges = twoPledges();
    routerState.query = { [PLEDGE_DEEP_LINK_PARAM]: OTHER_ID };
    render(<PledgesDashboard />);

    await screen.findByText("Recipient organization");
    expect(pledgeDeepLinkHref(OTHER_ID)).toContain(`${PLEDGE_DEEP_LINK_PARAM}=`);
    expect(pledgeDeepLinkHref(OTHER_ID)).toBe(`/pledges?${PLEDGE_DEEP_LINK_PARAM}=${OTHER_ID}`);
  });

  it("falls back to the first pledge when the link names one the fan does not have", async () => {
    // A stale link degrades to the normal dashboard rather than an empty panel.
    hookState.pledges = [pledge()];
    routerState.query = { [PLEDGE_DEEP_LINK_PARAM]: "99999999-9999-4999-8999-999999999999" };

    render(<PledgesDashboard />);

    await screen.findByText("Recipient organization");
    expect(screen.getAllByText("Test Guest").length).toBeGreaterThan(0);
  });

  it("ignores an empty param", async () => {
    hookState.pledges = twoPledges();
    routerState.query = { [PLEDGE_DEEP_LINK_PARAM]: "" };

    render(<PledgesDashboard />);

    await screen.findByText("Recipient organization");
    expect(screen.getAllByText("Test Guest").length).toBeGreaterThan(0);
  });
});

describe("PledgeCommunicationsList — the token has not resolved yet", () => {
  it("says it is loading rather than rendering a bare heading", async () => {
    // While the access token resolves the SWR key is null: nothing is in flight,
    // nothing arrived, nothing failed. Before the fourth state existed, all four
    // blocks were false and the section was a heading with nothing under it —
    // and on a receipt list, silence reads as "there are none".
    commsState.communications = [];
    commsState.isLoading = false;
    commsState.hasLoaded = false;
    commsState.error = undefined;

    render(<PledgesDashboard />);
    const list = await openReceipt();

    expect(screen.getByTestId("pledge-communications-loading")).toBeInTheDocument();
    expect(list.textContent).not.toMatch(/no emails have been queued/i);
  });

  it("does not claim an empty list before one has been read", async () => {
    commsState.communications = [];
    commsState.hasLoaded = false;
    render(<PledgesDashboard />);
    const list = await openReceipt();

    expect(list.textContent).not.toMatch(/no emails have been queued/i);
  });
});
