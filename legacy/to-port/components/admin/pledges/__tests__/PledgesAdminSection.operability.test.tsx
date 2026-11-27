jest.mock("@/hooks/usePledges", () => ({
  usePledgeAdminQueue: () => ({
    queue: [
      {
        nomination_key: "podcast-1::nominee-1",
        podcast_id: "podcast-1",
        podcast_name: "The Long Interview",
        podcast_slug: "the-long-interview",
        guest_name: "Mina Patel",
        pledge_count: 2,
        active_later_amount_cents: 4500,
        latest_created_at: "2026-08-13T00:00:00.000Z",
        pledge_ids: ["pledge-1", "pledge-2"],
      },
    ],
    error: null,
    isLoading: false,
    confirmEpisode: jest.fn(),
    closePledging: jest.fn(),
    chargeQueue: jest.fn(),
    refundPledge: jest.fn(),
  }),
  useVerifiedOrganizations: () => ({
    organizations: [],
    updateOrganization: jest.fn(),
    setOrganizationImage: jest.fn(),
    importFromEveryOrg: jest.fn(),
  }),
  useAdminOrganizationSuggestions: () => ({ suggestions: [], reviewSuggestion: jest.fn() }),
  useAdminPledges: () => ({ pledges: [], error: null, isLoading: false }),
  useAdminDisbursementsQueue: () => ({
    queues: { send_now: [], send_later: [] },
    markSendNowDisbursed: jest.fn(),
    markSendLaterDisbursed: jest.fn(),
  }),
  useAdminEveryOrgSearch: () => ({ results: [], isLoading: false }),
  useAdminBeneficiaries: () => ({
    assignments: [],
    freezeOverrideActive: false,
    environment: "testnet",
    freezeActive: null,
    error: null,
    isLoading: false,
    assign: jest.fn(),
    mutate: jest.fn(),
  }),
  useAdminPledgeSettings: () => ({
    settings: {
      environment: "testnet",
      beneficiary_freeze_override: false,
      beneficiary_freeze_override_available: true,
    },
    isLoading: false,
    error: null,
    setBeneficiaryFreezeOverride: jest.fn(),
  }),
}));

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PledgesAdminSection } from "@/legacy/to-port/components/admin/PledgesAdminSection";

describe("PledgesAdminSection U9 operability", () => {
  it("keeps episode confirmation and close-pledging on the standing-pledge queue", () => {
    render(<PledgesAdminSection />);

    expect(screen.getByRole("button", { name: "Confirm episode" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close pledging" })).toBeInTheDocument();
  });

  it("mounts the beneficiary and all-pledge ledger panes from the same admin section", async () => {
    const user = userEvent.setup();
    render(<PledgesAdminSection />);

    await user.click(screen.getByRole("tab", { name: "Beneficiaries" }));
    expect(await screen.findByText("Assign a beneficiary")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Ledger" }));
    expect(await screen.findByText("All pledges")).toBeInTheDocument();
  });

  /**
   * The freeze override is reachable from the SAME section, on a desktop and a phone: this
   * section renders one tab list, but the admin PAGE renders two (g144), which is how the
   * Polls tab once shipped invisible on every desktop.
   */
  it("mounts the pledge settings pane, where the beneficiary freeze is unlocked", async () => {
    const user = userEvent.setup();
    render(<PledgesAdminSection />);

    await user.click(screen.getByRole("tab", { name: "Settings" }));
    expect(
      await screen.findByRole("switch", {
        name: "Allow beneficiary changes on pledged nominations",
      })
    ).toBeInTheDocument();
  });
});
