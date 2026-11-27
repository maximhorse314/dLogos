import React from "react";
import { render, screen } from "@testing-library/react";
import { NominationSupportersSection } from "../NominationSupportersSection";

/**
 * The supporters table with the pledging UI off.
 *
 * A nomination can carry real backers and still show no Pledging tab on production. The
 * gate is inside this component rather than only at the caller, so a page that passes
 * `pledges` cannot bring the tab back on its own.
 */
jest.mock("@/lib/pledging/pledgingUi", () => ({
  usePledgingUiEnabled: () => mockPledgingUi,
}));
let mockPledgingUi = true;

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const BASE = {
  signatures: [],
  totalCount: 0,
  speakerName: "Ada Lovelace",
  hideTitle: true,
};

const PLEDGE = {
  rank: 1,
  backer_id: "b1",
  display_name: "Ada Lovelace",
  avatar_url: null,
  total_amount_cents: 5_000,
  first_pledged_at: "2026-08-01T00:00:00.000Z",
};

describe("the Pledging tab with pledging off", () => {
  beforeEach(() => {
    mockPledgingUi = false;
  });

  it("is absent even when the nomination has real backers", () => {
    render(<NominationSupportersSection {...BASE} pledges={[PLEDGE]} privateBackerCount={2} />);
    expect(screen.queryByRole("button", { name: "Pledging" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Pledged \$50/)).not.toBeInTheDocument();
  });

  it("drops a request from another surface to open it", () => {
    render(
      <NominationSupportersSection
        {...BASE}
        pledges={[PLEDGE]}
        focusTab={{ tab: "pledging", nonce: 1 }}
      />
    );
    expect(screen.queryByRole("button", { name: "Pledging" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Pledged \$50/)).not.toBeInTheDocument();
  });

  it("leaves the Boosting tab alone — boost is not flagged", () => {
    render(
      <NominationSupportersSection
        {...BASE}
        pledges={[PLEDGE]}
        boosts={[
          {
            id: "boost-1",
            profile_id: "p1",
            display_name: "A Booster",
            avatar_url: null,
            amount_cents: 2_500,
            paid_at: "2026-08-01T00:00:00.000Z",
          },
        ]}
      />
    );
    expect(screen.getByRole("button", { name: "Boosting" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pledging" })).not.toBeInTheDocument();
  });

  it("offers the tab again when pledging is on", () => {
    mockPledgingUi = true;
    render(<NominationSupportersSection {...BASE} pledges={[PLEDGE]} />);
    expect(screen.getByRole("button", { name: "Pledging" })).toBeInTheDocument();
  });
});
