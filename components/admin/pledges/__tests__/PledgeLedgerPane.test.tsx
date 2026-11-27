import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PledgeContract } from "@/interfaces/pledge";
import { PledgeLedgerPane } from "@/components/admin/pledges/PledgeLedgerPane";

const pledge = (overrides: Partial<PledgeContract>): PledgeContract =>
  ({
    id: "pledge-1",
    podcast_id: "podcast-1",
    podcast_name: "The Long Interview",
    podcast_slug: "the-long-interview",
    guest_name: "Mina Patel",
    nominee_profile_id: "nominee-1",
    total_amount_cents: 2500,
    send_now_amount_cents: 0,
    send_later_amount_cents: 2500,
    split_now_percent: 0,
    split_later_percent: 100,
    fee_cents: 100,
    earmark_cents: 2400,
    currency: "usd",
    recipient_organization_name: "Books for All",
    status: "confirmed",
    conditional_status: "active",
    expires_at: "2026-11-01T00:00:00.000Z",
    created_at: "2026-08-13T00:00:00.000Z",
    is_public: true,
    allowed_actions: {
      can_cancel_later: true,
      can_retry: false,
      can_refund: false,
      can_pledge_more: false,
      can_renew: false,
      can_reactivate: false,
      can_reaffirm: false,
      can_update_card: false,
    },
    ...overrides,
  }) as PledgeContract;

describe("PledgeLedgerPane", () => {
  it("renders every pledge state and keeps private rows in the admin ledger", () => {
    render(
      <PledgeLedgerPane
        pledges={[
          pledge({ id: "confirmed-pledge" }),
          pledge({
            id: "failed-pledge",
            guest_name: "Omar Reyes",
            status: "failed",
            conditional_status: "failed",
            is_public: false,
          }),
        ]}
        isLoading={false}
        error={null}
      />
    );

    expect(screen.getByText("confirmed-pledge")).toBeInTheDocument();
    expect(screen.getByText("failed-pledge")).toBeInTheDocument();
    expect(screen.getByText("Private")).toBeInTheDocument();
    expect(screen.getByText("Showing 2 of 2 pledges.")).toBeInTheDocument();
  });

  it("filters without dropping the underlying all-pledge result", async () => {
    render(
      <PledgeLedgerPane
        pledges={[
          pledge({ id: "confirmed-pledge" }),
          pledge({
            id: "failed-pledge",
            guest_name: "Omar Reyes",
            status: "failed",
            conditional_status: "failed",
          }),
        ]}
        isLoading={false}
        error={null}
      />
    );

    fireEvent.change(screen.getByLabelText("Pledge state"), { target: { value: "failed" } });

    expect(screen.queryByText("confirmed-pledge")).not.toBeInTheDocument();
    expect(screen.getByText("failed-pledge")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Pledge state"), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Search the ledger"), { target: { value: "mina" } });

    await waitFor(() => expect(screen.getByText("confirmed-pledge")).toBeInTheDocument());
    expect(screen.queryByText("failed-pledge")).not.toBeInTheDocument();
  });
});
