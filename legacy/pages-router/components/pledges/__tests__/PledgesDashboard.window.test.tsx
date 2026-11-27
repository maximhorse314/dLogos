/**
 * P5-R7 AT THE SURFACE. The mapper reporting null is only half the fix; the other half is that no
 * pledge surface may turn that null into a day. These tests drive the dashboard with a null
 * `expires_at` and assert that nothing date-shaped renders, and separately that the two age banners
 * are anchored on the window rather than on `created_at`.
 *
 * The banners they replace read `daysSince(created_at)` against 60 and 170 — landmarks of the
 * retired 180-day window. On a 90-day pledge day 170 is unreachable, so the "release window is
 * almost up" warning could never fire at all.
 */
jest.mock("next/router", () => ({
  useRouter: () => ({ query: {}, replace: jest.fn(), push: jest.fn() }),
}));
// Signed out: the receipt list's token read rejects (and the query stays disabled), as for a
// fan with no session. Mocked at the source so the real getFEAccessToken's log stays out.
jest.mock("@/utils/auth", () => ({
  ...jest.requireActual("@/utils/auth"),
  getFEAccessToken: jest.fn(() => Promise.reject(new Error("Authentication required: No valid session found"))),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/components/nominate/useNominateFlow", () => ({
  useNominateFlow: () => ({ open: jest.fn(), close: jest.fn(), modal: null }),
}));

const hookState: {
  pledges: Array<Record<string, unknown>>;
  cancelLaterCharge: jest.Mock;
} = { pledges: [], cancelLaterCharge: jest.fn() };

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

import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PledgesDashboard } from "@/components/pledges/PledgesDashboard";
import { PLEDGE_WINDOW_CLOSING_LEAD_DAYS } from "@/components/pledges/pledgeWindow";
import { formatConsentDate } from "@/lib/pledging/shared";
import { getAllowedActions } from "@/lib/pledging/server";
import type { ConditionalPledgeStatus, PledgeStatus } from "@/interfaces/pledge";

/** See the note in `PledgesDashboard.conditional.test.tsx`: a real client, not a mocked hook. */
const withQueryClient = (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

const DAY_MS = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();
const agedDays = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

/**
 * The flags come from the server's own function (P5-R8), and here that matters for a specific reason:
 * without them `pledgeActions` fails closed, and "offers no renewal control for a pledge with no
 * window" would pass because the flags were missing rather than because the unassigned-window guard
 * works. Deriving them makes that test prove what it claims.
 */
const pledge = (overrides: Record<string, unknown> = {}) => withDerivedActions({
  id: "44444444-4444-4444-8444-444444444444",
  podcast_id: "22222222-2222-4222-8222-222222222222",
  podcast_name: "The Test Show",
  podcast_slug: "the-test-show",
  guest_name: "Test Guest",
  nominee_profile_id: "33333333-3333-4333-8333-333333333333",
  guest_x_handle: "@testguest",
  total_amount_cents: 2500,
  send_now_amount_cents: 0,
  send_later_amount_cents: 2500,
  split_now_percent: 0,
  split_later_percent: 100,
  fee_cents: 125,
  earmark_cents: 2375,
  currency: "usd",
  recipient_organization_name: "Test Beneficiary",
  status: "confirmed",
  conditional_status: "active",
  expires_at: inDays(60),
  created_at: agedDays(30),
  is_public: true,
  ...overrides,
});

/**
 * Attaches the flags `mapPledgeRowToContract` would have attached for this row.
 *
 * Generic so the fixture keeps its literal shape: a `Record<string, unknown>` return would lose every
 * field name and `pledge.id` would stop compiling at the call sites.
 */
function withDerivedActions<T extends Record<string, unknown>>(row: T) {
  return {
    ...row,
    allowed_actions:
      row.allowed_actions ??
      getAllowedActions({
        status: row.status as PledgeStatus,
        conditional_status: row.conditional_status as ConditionalPledgeStatus,
        renewal_count: row.renewal_count as number | undefined,
        reaffirmation_required_at: row.reaffirmation_required_at as string | undefined,
      }),
  };
}

const renderWith = (rows: Array<Record<string, unknown>>) => {
  hookState.pledges = rows;
  return withQueryClient(<PledgesDashboard />);
};

beforeEach(() => {
  jest.clearAllMocks();
  hookState.cancelLaterCharge = jest.fn().mockResolvedValue(undefined);
});

describe("PledgesDashboard — an unassigned window states itself", () => {
  it("renders no expiry chip and no expiry date when the column is null", async () => {
    renderWith([pledge({ expires_at: null })]);
    await screen.findByText("Recipient organization");

    expect(screen.queryByText(/^exp /)).toBeNull();
    expect(screen.getByTestId("detail-expires-on")).toHaveTextContent("Not assigned");
    // The synthesized date was always ~90 days out. Nothing shaped like a date may appear on
    // this card at all, which is the assertion a reintroduced fallback fails.
    expect(screen.queryByText(/\b[A-Z][a-z]{2} \d{1,2}, \d{4}\b/)).toBeNull();
  });

  it("says so in words, and says nothing was charged", async () => {
    renderWith([pledge({ expires_at: null })]);

    const notice = await screen.findByTestId("pledge-list-window-notice-unassigned");
    expect(notice).toHaveTextContent(/no closing date is recorded/i);
    expect(notice).toHaveTextContent(/nothing has been charged/i);
  });

  /** The renewal panel stands down rather than offering an action the route refuses. */
  it("offers no renewal control for a pledge with no window", async () => {
    renderWith([pledge({ expires_at: null })]);
    await screen.findByText("Recipient organization");

    expect(screen.queryByRole("button", { name: /extend this pledge/i })).toBeNull();
    expect(document.querySelector("[data-pledge-renewal-panel]")).toBeNull();
  });

  it("drops the deadline clause from the pending-release sentence", async () => {
    renderWith([pledge({ expires_at: null })]);
    await screen.findByText("Recipient organization");

    expect(
      screen.getByText(/dLogos will charge the later amount automatically once the episode is published/i)
    ).toBeInTheDocument();
  });
});

describe("PledgesDashboard — the banners anchor on the window, not on age", () => {
  it("warns only inside the first reminder's lead time", async () => {
    renderWith([pledge({ expires_at: inDays(PLEDGE_WINDOW_CLOSING_LEAD_DAYS - 1) })]);

    const notice = await screen.findByTestId("pledge-list-window-notice-closing");
    expect(notice).toHaveTextContent(/this pledge closes on/i);
    expect(notice).toHaveTextContent(/nothing is charged/i);
  });

  /**
   * THE CASE THE OLD LANDMARKS GOT WRONG. A pledge 80 days old with a freshly renewed window is
   * nowhere near closing, and `daysSince(created_at) >= 60` would have warned about it.
   */
  it("does not warn on an old pledge whose window was renewed", async () => {
    renderWith([pledge({ created_at: agedDays(80), expires_at: inDays(85) })]);
    await screen.findByText("Recipient organization");

    expect(screen.queryByTestId("pledge-list-window-notice-closing")).toBeNull();
    expect(screen.getByTestId("pledge-list-window-notice-waiting")).toBeInTheDocument();
  });

  /**
   * THE CASE THE OLD LANDMARKS COULD NOT REACH. Day 170 of a 90-day window does not exist on a live
   * pledge, so the red warning never fired for anyone. A window two days out warns now.
   */
  it("warns on a window two days out, which the retired 170-day landmark never could", async () => {
    renderWith([pledge({ created_at: agedDays(88), expires_at: inDays(2) })]);

    expect(await screen.findByTestId("pledge-list-window-notice-closing")).toBeInTheDocument();
  });

  it("states the row's own date in the warning, through the consent formatter", async () => {
    const expiresAt = inDays(3);
    renderWith([pledge({ expires_at: expiresAt })]);

    const notice = await screen.findByTestId("pledge-list-window-notice-closing");
    expect(notice).toHaveTextContent(formatConsentDate(expiresAt));
  });

  it("says nothing at all once the pledge has settled", async () => {
    renderWith([pledge({ conditional_status: "charged", expires_at: inDays(2) })]);
    await screen.findByText("Recipient organization");

    expect(document.querySelector("[data-pledge-window-notice]")).toBeNull();
  });
});
