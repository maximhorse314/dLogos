const mockUseUserPledges = jest.fn();
jest.mock("@/hooks/usePledges", () => ({
  useUserPledges: () => mockUseUserPledges(),
}));

import { render, screen } from "@testing-library/react";
import { FanPledgesStrip } from "../FanPledgesStrip";

/**
 * The fan profile's owner-only pledges strip (P6a U8, P6-R3).
 *
 * The assertion that matters is the ABSENCE for a visitor: this is money on a
 * page strangers read, and P6-R3 kept it off the public activity feed for exactly
 * that reason. A regression here publishes a fan's pledge history to anyone who
 * opens their profile.
 */

const pledge = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  podcast_id: "pod-1",
  podcast_name: "The Analytical Engine",
  guest_name: "Ada Lovelace",
  nominee_profile_id: "nom-1",
  total_amount_cents: 2500,
  status: "confirmed",
  conditional_status: "active",
  ...over,
});

describe("FanPledgesStrip", () => {
  beforeEach(() => mockUseUserPledges.mockReturnValue({ pledges: [pledge()] }));

  it("shows the owner their own pledges", () => {
    render(<FanPledgesStrip isProfileOwner />);
    expect(screen.getByText("Your pledges")).toBeInTheDocument();
    expect(screen.getByText("$25")).toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace on The Analytical Engine")).toBeInTheDocument();
  });

  // THE LOAD-BEARING ONE.
  it("shows a VISITOR nothing, even when the hook has rows", () => {
    const { container } = render(<FanPledgesStrip isProfileOwner={false} />);
    expect(container.querySelector("[data-fan-pledges]")).toBeNull();
    expect(screen.queryByText(/pledge/i)).toBeNull();
    expect(screen.queryByText("$25")).toBeNull();
  });

  // The whole-phase state: saving is off, so nobody has a pledge.
  it("renders nothing for an owner with no pledges rather than an empty frame", () => {
    mockUseUserPledges.mockReturnValue({ pledges: [] });
    const { container } = render(<FanPledgesStrip isProfileOwner />);
    expect(container.querySelector("[data-fan-pledges]")).toBeNull();
    expect(screen.queryByText("Your pledges")).toBeNull();
  });

  it("labels a pledge that no longer stands instead of dropping the row", () => {
    mockUseUserPledges.mockReturnValue({
      pledges: [pledge({ id: "p2", status: "confirmed", conditional_status: "canceled" })],
    });
    render(<FanPledgesStrip isProfileOwner />);
    expect(screen.getByText("Revoked")).toBeInTheDocument();
    // The row is still there: it is part of the fan's own record.
    expect(screen.getByText("$25")).toBeInTheDocument();
  });

  it("labels a standing pledge with nothing at all", () => {
    render(<FanPledgesStrip isProfileOwner />);
    expect(screen.queryByText("Revoked")).toBeNull();
    expect(screen.queryByText("Expired")).toBeNull();
  });

  // Charging is off, and no surface may name a date that does not exist.
  it("names no charge date", () => {
    const { container } = render(<FanPledgesStrip isProfileOwner />);
    expect(container.textContent ?? "").not.toMatch(/charged on|will be charged|\bby [A-Z][a-z]{2} \d/);
  });
});
