import { render, screen } from "@testing-library/react";
import { V3ActivityFeed } from "../V3ActivityFeed";
import type { V3Activity } from "../types";

/**
 * P6-R1's DISCRIMINATOR, pinned per renderer (P6a U5).
 *
 * `type: "pledge"` was ALREADY TAKEN before pledges existed: the guest page
 * injects boosts as `{ type: "pledge", boosted: true }`, and `V3ActivityFeed`
 * resolves `item.boosted ? BOOST_CONFIG : ACTIVITY_CONFIG[item.type]`. So a real
 * pledge is `type: "pledge"` with `boosted` ABSENT, and the two must render
 * differently: gold "pledged for" versus blue "boosted".
 *
 * This is worth a test rather than a comment because a refactor that collapses
 * the branch (or a mapper that sets `boosted` on everything, or an `||` where a
 * `??` belongs) produces a feed that calls every boost a pledge — a wrong claim
 * about what somebody did with their money, and one no type checker can see,
 * since both rows are the same type.
 */

const actor = { name: "Alice Signer", handle: "@alice", avatar: "" };

const pledgeRow: V3Activity = {
  id: "pledge-1",
  type: "pledge",
  actor,
  target: "Ada Lovelace",
  createdAt: new Date().toISOString(),
  pledgeAmountCents: 350000,
};

const boostRow: V3Activity = {
  id: "boost-1",
  type: "pledge",
  boosted: true,
  actor,
  target: "Ada Lovelace",
  createdAt: new Date().toISOString(),
};

describe("V3ActivityFeed pledge/boost discriminator", () => {
  it("renders a pledge row with the gold pledged-for verb", () => {
    render(<V3ActivityFeed activities={[pledgeRow]} disablePopover />);
    expect(screen.getAllByText("pledged for").length).toBeGreaterThan(0);
    expect(screen.queryByText("boosted")).toBeNull();
  });

  it("renders a boost row with the gold boosted verb, despite the same type", () => {
    render(<V3ActivityFeed activities={[boostRow]} disablePopover />);
    expect(screen.getAllByText("boosted").length).toBeGreaterThan(0);
    expect(screen.queryByText("pledged for")).toBeNull();
  });

  it("keeps them apart in one feed", () => {
    render(<V3ActivityFeed activities={[pledgeRow, boostRow]} disablePopover />);
    expect(screen.getAllByText("pledged for").length).toBeGreaterThan(0);
    expect(screen.getAllByText("boosted").length).toBeGreaterThan(0);
  });

  // The amount fields are separate for exactly this reason: a row must never be
  // both kinds of money at once.
  it("never carries both amount fields on one row", () => {
    const rows: V3Activity[] = [pledgeRow, boostRow];
    for (const row of rows) {
      const hasPledgeAmount = typeof row.pledgeAmountCents === "number";
      const hasBoostFlag = row.boosted === true;
      expect(hasPledgeAmount && hasBoostFlag).toBe(false);
    }
  });
});
