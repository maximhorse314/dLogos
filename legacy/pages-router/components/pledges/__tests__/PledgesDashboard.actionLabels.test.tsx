/**
 * F6, ROUND 2: THE GUARD THAT MAKES THE NEXT STRAY LITERAL FAIL.
 *
 * The first pass moved Track C's explanatory sentences into `pledgeSurfaceCopy` and claimed the
 * components owned no fan-facing literals. That was false of the LABELS — "Start a new pledge", "Change
 * this pledge", the revoke pair and the renewal panel's three action labels all stayed inline, and the
 * review proved it by injecting four rule violations into one of them and watching 1163 tests pass.
 *
 * Moving them into the policed table fixes those seven. This file is what stops the eighth: every control
 * a fan can press carries `data-pledge-action`, and its visible text must be a MEMBER of
 * `PLEDGE_ACTION_LABEL_SET`. A literal typed straight into JSX fails here even if the register net never
 * learns about it, because the net can only police strings it is handed and this asserts the handover.
 *
 * The pair matters: the net polices the CONTENT of every label, this polices that no label comes from
 * anywhere else. Neither alone is sufficient.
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

const hookState: { pledges: Array<Record<string, unknown>>; cancelLaterCharge: jest.Mock } = {
  pledges: [],
  cancelLaterCharge: jest.fn(),
};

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
import {
  PLEDGE_ACTION_LABELS,
  PLEDGE_ACTION_LABEL_SET,
} from "@/components/pledges/pledgeSurfaceCopy";
import { getAllowedActions } from "@/lib/pledging/server";
import type { ConditionalPledgeStatus, PledgeStatus } from "@/interfaces/pledge";

const DAY_MS = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();

const pledge = (overrides: Record<string, unknown> = {}) => {
  const row: Record<string, unknown> = {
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
    created_at: new Date(Date.now() - 30 * DAY_MS).toISOString(),
    is_public: true,
    renewal_count: 0,
    reaffirmation_required_at: null,
    ...overrides,
  };

  return {
    ...row,
    allowed_actions:
      row.allowed_actions ??
      getAllowedActions({
        status: row.status as PledgeStatus,
        conditional_status: row.conditional_status as ConditionalPledgeStatus,
        renewal_count: row.renewal_count as number,
        reaffirmation_required_at: row.reaffirmation_required_at as string | null,
      }),
  };
};

const renderWith = (rows: Array<Record<string, unknown>>) => {
  hookState.pledges = rows;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <PledgesDashboard />
    </QueryClientProvider>
  );
};

/** The visible text of every control carrying `data-pledge-action`. */
const actionLabels = () =>
  Array.from(document.querySelectorAll("[data-pledge-action]")).map((node) =>
    (node.textContent ?? "").trim()
  );

beforeEach(() => {
  jest.clearAllMocks();
  hookState.cancelLaterCharge = jest.fn().mockResolvedValue(undefined);
});

describe("every action control is named from the policed table", () => {
  /**
   * ONE CASE PER STATE THAT PUTS A DIFFERENT SET OF CONTROLS ON SCREEN, so the sweep sees all of them
   * across the file rather than only the ones a live pledge happens to render.
   */
  const cases: Array<[string, Record<string, unknown>]> = [
    ["a live pledge (revoke, and the renewal panel's renew)", {}],
    ["a pending draft (the redraft offer)", { status: "pending", conditional_status: "none" }],
    ["a lapsed pledge (the new-pledge offer, and reactivation)", {
      status: "expired",
      conditional_status: "expired",
      expires_at: inDays(-5),
    }],
    ["a declined charge (both cures)", { conditional_status: "failed" }],
    ["a card-brand change (re-affirm)", { reaffirmation_required_at: new Date().toISOString() }],
  ];

  it.each(cases)("%s", async (_name, overrides) => {
    renderWith([pledge(overrides)]);
    await screen.findByText("Recipient organization");

    const labels = actionLabels();
    expect(labels.length).toBeGreaterThan(0);

    for (const label of labels) {
      expect(PLEDGE_ACTION_LABEL_SET.has(label)).toBe(true);
    }
  });

  /**
   * COVERAGE, so the sweep above cannot pass by rendering one control five times. Every label in the
   * table except the two that belong to a surface this suite does not mount must appear somewhere.
   */
  it("reaches most of the table across those states", async () => {
    const seen = new Set<string>();

    for (const [, overrides] of cases) {
      const { unmount } = renderWith([pledge(overrides)]);
      await screen.findByText("Recipient organization");
      for (const label of actionLabels()) seen.add(label);
      unmount();
    }

    // The send-now variant needs a legacy row, which the cases above deliberately do not carry.
    expect(seen.has(PLEDGE_ACTION_LABELS.revokePledge)).toBe(true);
    expect(seen.has(PLEDGE_ACTION_LABELS.changePledge)).toBe(true);
    expect(seen.has(PLEDGE_ACTION_LABELS.startNewPledge)).toBe(true);
    expect(seen.has(PLEDGE_ACTION_LABELS.updateCard)).toBe(true);
    /*
     * The renew CONTROL is gone with the extend card (Ankit, 2026-08-13) while its label
     * stays in the policed table, so the assertion inverts: what this now guards is that
     * no state on the dashboard renders the offer.
     */
    expect(seen.has(PLEDGE_ACTION_LABELS.renew)).toBe(false);
    expect(seen.has(PLEDGE_ACTION_LABELS.reaffirm)).toBe(true);
    expect(seen.has(PLEDGE_ACTION_LABELS.reactivate)).toBe(true);
  });

  it("uses the narrower revoke label for a legacy row that really has two portions", async () => {
    renderWith([pledge({ send_now_amount_cents: 500, send_later_amount_cents: 2000 })]);
    await screen.findByText("Recipient organization");

    expect(actionLabels()).toContain(PLEDGE_ACTION_LABELS.cancelLaterCharge);
    for (const label of actionLabels()) {
      expect(PLEDGE_ACTION_LABEL_SET.has(label)).toBe(true);
    }
  });
});
